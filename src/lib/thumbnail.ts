import { toPng } from "html-to-image";

/**
 * ── 统一穿搭缩略图生成 ──
 *
 * 移动端核心策略：截图前将画布内所有 <img> 的 src
 * 强制转为稳定的 Base64 data URL，彻底杜绝 WebKitBlobResource 错误。
 *
 * 处理流程：
 * 1. 遍历所有 <img>，fetch → blob → FileReader → data: URL
 * 2. 等每张图 onload 确认解码完毕
 * 3. toPng 截图（此时所有 src 都是内联 Base64）
 * 4. 裁切 + 正方形 + 边框
 * 5. 还原 src（不污染 DOM）
 */

const OUTPUT_SIZE = 400;
const BG_COLOR = "#FFFFFF";
const BORDER_COLOR = "#F0EBE0";
const BORDER_WIDTH = 8;
const CORNER_RADIUS = 24;
const JPEG_QUALITY = 0.88;

/**
 * 任意图片 URL（http://, blob://, data:）→ 稳定 Base64 data URL。
 * 已经是 data: 的直接返回。
 */
async function imgUrlToBase64(src: string): Promise<string> {
  if (src.startsWith("data:")) return src;
  try {
    const resp = await fetch(src, { mode: "cors" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch (e) {
    console.warn("[Blob修复] 单张转换失败:", src.slice(0, 80), e);
    return "";
  }
}

/**
 * 强制将画布内所有 <img> 转为 Base64，每张显式等待 onload。
 * 返回还原函数。
 */
export async function convertAllImagesToBase64(el: HTMLElement): Promise<() => void> {
  const imgs = Array.from(el.querySelectorAll<HTMLImageElement>("img"));
  const rollback: [HTMLImageElement, string][] = [];
  let converted = 0;
  let skipped = 0;

  for (const img of imgs) {
    const origSrc = img.src;

    // 跳过空/about:blank/本页面 URL
    if (!origSrc || origSrc === window.location.href || origSrc.startsWith("about:")) continue;
    // 已经是 base64 且已加载完成 → 跳过
    if (origSrc.startsWith("data:") && img.complete && img.naturalWidth > 0) continue;

    // ═══════════════════════════════════════════
    // 优先使用 data-original-src（稳定的云端 URL）
    // 避免移动端 WebKitBlobResource 错误
    // ═══════════════════════════════════════════
    const stableSrc = img.dataset.originalSrc || "";
    const fetchUrl = (stableSrc && stableSrc.startsWith("http")) ? stableSrc : origSrc;

    if (fetchUrl !== origSrc) {
      console.log("[截图] 使用原始URL: " + fetchUrl.slice(0, 100));
    }

    const base64 = await imgUrlToBase64(fetchUrl);
    if (!base64) {
      skipped++;
      console.warn("[截图] 跳过无法加载的图片: " + fetchUrl.slice(0, 80));
      continue;
    }

    rollback.push([img, origSrc]);
    converted++;

    // 写入新 src 并显式等待 onload
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      const t = setTimeout(done, 5000);

      const onDone = () => { clearTimeout(t); resolve(); };
      img.addEventListener("load", () => onDone(), { once: true });
      img.addEventListener("error", () => { skipped++; onDone(); }, { once: true });
      img.src = base64;
    });
  }

  console.log(`[截图] 转换完成：${converted} 张成功，${skipped} 张跳过`);
  return () => {
    for (const [img, orig] of rollback) img.src = orig;
  };
}

/** 从 data URL 创建 Image */
function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = dataUrl;
  });
}

/**
 * 扫描图片像素，找出非背景色的内容包围盒。
 * 背景判定：亮度 > 240 且饱和度 < 10% 视为空白。
 */
function findContentBounds(img: HTMLImageElement): { left: number; top: number; right: number; bottom: number } | null {
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

  let minX = canvas.width, minY = canvas.height, maxX = 0, maxY = 0;
  let hasContent = false;

  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const i = (y * canvas.width + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
      if (a < 20) continue;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
      if (lum > 245 && sat < 0.08) continue;
      hasContent = true;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  return hasContent ? { left: minX, top: minY, right: maxX, bottom: maxY } : null;
}

/**
 * 将截图内容居中放置在 400×400 正方形画布上，白色背景 + 浅米色边框。
 */
async function cropToSquare(pngDataUrl: string): Promise<string> {
  const sourceImg = await loadImageFromDataUrl(pngDataUrl);
  const bounds = findContentBounds(sourceImg);

  const out = document.createElement("canvas");
  out.width = OUTPUT_SIZE;
  out.height = OUTPUT_SIZE;
  const octx = out.getContext("2d")!;

  const roundedPath = () => {
    octx.beginPath();
    octx.moveTo(CORNER_RADIUS, 0);
    octx.lineTo(OUTPUT_SIZE - CORNER_RADIUS, 0);
    octx.arcTo(OUTPUT_SIZE, 0, OUTPUT_SIZE, CORNER_RADIUS, CORNER_RADIUS);
    octx.lineTo(OUTPUT_SIZE, OUTPUT_SIZE - CORNER_RADIUS);
    octx.arcTo(OUTPUT_SIZE, OUTPUT_SIZE, OUTPUT_SIZE - CORNER_RADIUS, OUTPUT_SIZE, CORNER_RADIUS);
    octx.lineTo(CORNER_RADIUS, OUTPUT_SIZE);
    octx.arcTo(0, OUTPUT_SIZE, 0, OUTPUT_SIZE - CORNER_RADIUS, CORNER_RADIUS);
    octx.lineTo(0, CORNER_RADIUS);
    octx.arcTo(0, 0, CORNER_RADIUS, 0, CORNER_RADIUS);
    octx.closePath();
  };
  roundedPath();
  octx.save();
  octx.clip();

  octx.fillStyle = BG_COLOR;
  octx.fill();

  const innerPadding = BORDER_WIDTH * 2;
  const usable = OUTPUT_SIZE - innerPadding;

  if (!bounds || bounds.right <= bounds.left || bounds.bottom <= bounds.top) {
    const scale = Math.min(usable / sourceImg.naturalWidth, usable / sourceImg.naturalHeight) * 0.85;
    const sw = sourceImg.naturalWidth * scale;
    const sh = sourceImg.naturalHeight * scale;
    octx.drawImage(sourceImg, (OUTPUT_SIZE - sw) / 2, (OUTPUT_SIZE - sh) / 2, sw, sh);
  } else {
    let cw = bounds.right - bounds.left + 1;
    let ch = bounds.bottom - bounds.top + 1;
    const pad = Math.max(cw, ch) * 0.13;
    cw += pad * 2;
    ch += pad * 2;
    const srcLeft = Math.max(0, bounds.left - pad);
    const srcTop = Math.max(0, bounds.top - pad);
    const srcW = Math.min(cw, sourceImg.naturalWidth - srcLeft);
    const srcH = Math.min(ch, sourceImg.naturalHeight - srcTop);
    const scale = Math.min(usable / srcW, usable / srcH);
    const dw = srcW * scale;
    const dh = srcH * scale;
    const dx = (OUTPUT_SIZE - dw) / 2;
    const dy = (OUTPUT_SIZE - dh) / 2;
    octx.drawImage(sourceImg, srcLeft, srcTop, srcW, srcH, dx, dy, dw, dh);
  }

  octx.restore();
  roundedPath();
  octx.strokeStyle = BORDER_COLOR;
  octx.lineWidth = BORDER_WIDTH;
  octx.stroke();

  return out.toDataURL("image/jpeg", JPEG_QUALITY);
}

/**
 * 单次截图执行（供 retry 包装调用）
 */
async function doCapture(el: HTMLElement): Promise<string> {
  const itemCount = el.querySelectorAll<HTMLElement>('[data-outfit-item]').length || el.children.length;
  const imgCount = el.querySelectorAll<HTMLImageElement>("img").length;
  const rect = el.getBoundingClientRect();
  console.log(`[缩略图] 生成模式：截图，画布尺寸：${Math.round(rect.width)}×${Math.round(rect.height)}，衣物数量：${itemCount}，图片数量：${imgCount}`);

  // 核心：所有图片转 Base64（Blob + HTTP 全覆盖）
  const restore = await convertAllImagesToBase64(el);

  try {
    // 等一帧让布局稳定
    await new Promise((r) => setTimeout(r, 100));
    const pngDataUrl = await toPng(el, {
      backgroundColor: "#ffffff",
      pixelRatio: 2,
      skipFonts: true,
      filter: (node: Node) => {
        const el2 = node as HTMLElement;
        const skipHosts = ["translate", ".gstatic.com", "google"];
        if (el2.tagName === "LINK" && (el2 as HTMLLinkElement).href && skipHosts.some(h => (el2 as HTMLLinkElement).href.includes(h))) return false;
        if (el2.tagName === "IMG" && (el2 as HTMLImageElement).src && skipHosts.some(h => (el2 as HTMLImageElement).src.includes(h))) return false;
        return true;
      },
    });
    if (!pngDataUrl) return "";
    return await cropToSquare(pngDataUrl);
  } finally {
    restore();
  }
}

/**
 * 统一缩略图生成入口（含重试）。
 *
 * @param canvasElement - 画布 DOM 元素引用（可选，默认查找 [data-outfit-canvas]）
 * @returns JPEG data URL，失败返回空字符串
 */
export async function generateOutfitThumbnail(
  canvasElement?: HTMLElement | null
): Promise<string> {
  const el = canvasElement || document.querySelector("[data-outfit-canvas]") as HTMLElement | null;
  if (!el) {
    console.warn("[generateOutfitThumbnail] 未找到画布元素");
    return "";
  }

  // 首次尝试
  try {
    return await doCapture(el);
  } catch (e) {
    console.warn("[缩略图] 首次截图失败，自动重试...", e);
  }

  // 等待一下再重试（让被 GC 的 Blob 有机会重新 fetch）
  await new Promise((r) => setTimeout(r, 800));

  try {
    return await doCapture(el);
  } catch (e) {
    console.error("[generateOutfitThumbnail] 重试仍失败:", e);
    return "";
  }
}

/**
 * @deprecated 使用 generateOutfitThumbnail 替代。
 */
/**
 * 快速预览图（200px 宽，低分辨率，保存即显示）。
 */
export async function generateQuickPreview(
  canvasElement?: HTMLElement | null
): Promise<string> {
  const el = canvasElement || document.querySelector("[data-outfit-canvas]") as HTMLElement | null;
  if (!el) return "";
  try {
    const restore = await convertAllImagesToBase64(el);
    try {
      await new Promise((r) => setTimeout(r, 100));
      return await toPng(el, {
        backgroundColor: "#ffffff",
        pixelRatio: 1,
        skipFonts: true,
        filter: (node: Node) => {
          const el2 = node as HTMLElement;
          const skipHosts = ["translate", ".gstatic.com", "google"];
          if (el2.tagName === "LINK" && (el2 as HTMLLinkElement).href && skipHosts.some(h => (el2 as HTMLLinkElement).href.includes(h))) return false;
          if (el2.tagName === "IMG" && (el2 as HTMLImageElement).src && skipHosts.some(h => (el2 as HTMLImageElement).src.includes(h))) return false;
          return true;
        },
      });
    } finally {
      restore();
    }
  } catch {
    return "";
  }
}

export const captureOutfitThumbnail = generateOutfitThumbnail;
