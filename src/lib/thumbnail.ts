import { toPng } from "html-to-image";

/**
 * ── 统一穿搭缩略图生成 ──
 *
 * 所有调用方（保存/收藏/分享/日历）共用此函数，保证风格统一。
 *
 * 处理流程：
 * 1. 将 DOM 内 blob:// 图片转为 data: URL（html-to-image 无法处理 blob://）
 * 2. 调用 toPng 截取画布
 * 3. 裁切内容区域（去除空白边缘）
 * 4. 补全为正方形，渐变背景填充
 * 5. 输出 400×400 JPEG data URL
 */

const OUTPUT_SIZE = 400;
const BG_COLOR = "#FFFFFF";
const BORDER_COLOR = "#F0EBE0";
const BORDER_WIDTH = 8;
const CORNER_RADIUS = 24;
const JPEG_QUALITY = 0.88;

/** blob:// URL → data: URL（读取 Blob，通过 FileReader 获得 base64） */
async function blobUrlToDataUrl(blobUrl: string): Promise<string> {
  const resp = await fetch(blobUrl);
  const blob = await resp.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/** 等待元素内所有 <img> 加载完成（含异步 Image 解码） */
async function waitForAllImages(el: HTMLElement, timeoutMs = 4000): Promise<void> {
  const imgs = el.querySelectorAll<HTMLImageElement>("img");
  if (imgs.length === 0) return;
  const promises = Array.from(imgs).map(async (img) => {
    // 已经加载完成且尺寸 > 0 → 跳过
    if (img.complete && img.naturalWidth > 0) return;
    return new Promise<void>((resolve) => {
      const done = () => resolve();
      const timeout = setTimeout(done, timeoutMs);
      const cleanup = () => { clearTimeout(timeout); };
      img.addEventListener("load", cleanup, { once: true });
      img.addEventListener("loadend", done, { once: true });
      img.addEventListener("error", done, { once: true });
    });
  });
  await Promise.all(promises);
}

/** 将所有 blob:// src 替换为 data: URL，返回还原函数 */
async function fixBlobImages(el: HTMLElement): Promise<() => void> {
  const imgs = el.querySelectorAll<HTMLImageElement>("img");
  const rollback: [HTMLImageElement, string][] = [];
  for (const img of imgs) {
    if (img.src.startsWith("blob:")) {
      try {
        const dataUrl = await blobUrlToDataUrl(img.src);
        rollback.push([img, img.src]);
        img.src = dataUrl;
      } catch {
        // 该图片无法转换 → 跳过（还原时也不影响）
      }
    }
  }
  return () => {
    for (const [img, orig] of rollback) {
      img.src = orig;
    }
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
      if (lum > 245 && sat < 0.08) continue; // 接近白色的纯白/浅灰背景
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

  // 圆角路径（用于裁剪内容 + 白色背景 + 边框）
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

  // 白色背景
  octx.fillStyle = BG_COLOR;
  octx.fill();

  // 可用区域（留出边框）
  const innerPadding = BORDER_WIDTH * 2;
  const usable = OUTPUT_SIZE - innerPadding;

  if (!bounds || bounds.right <= bounds.left || bounds.bottom <= bounds.top) {
    // 无有效内容 → 整张图居中放置
    const scale = Math.min(usable / sourceImg.naturalWidth, usable / sourceImg.naturalHeight) * 0.85;
    const sw = sourceImg.naturalWidth * scale;
    const sh = sourceImg.naturalHeight * scale;
    octx.drawImage(sourceImg, (OUTPUT_SIZE - sw) / 2, (OUTPUT_SIZE - sh) / 2, sw, sh);
  } else {
    // 裁切内容区域，增加 13% 边距后再居中放置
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

  // 恢复变换层，重新画路径画边框
  octx.restore();
  roundedPath();
  octx.strokeStyle = BORDER_COLOR;
  octx.lineWidth = BORDER_WIDTH;
  octx.stroke();

  return out.toDataURL("image/jpeg", JPEG_QUALITY);
}

/**
 * 统一缩略图生成入口。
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

  // 截图前统计
  const itemCount = el.querySelectorAll<HTMLElement>('[data-outfit-item]').length || el.children.length;
  const imgCount = el.querySelectorAll<HTMLImageElement>("img").length;
  const rect = el.getBoundingClientRect();
  console.log(`[缩略图] 生成模式：截图，画布尺寸：${Math.round(rect.width)}×${Math.round(rect.height)}，衣物数量：${itemCount}，图片数量：${imgCount}`);

  // 1. 等待所有图片加载完成（移动端关键 — 图片异步加载可能导致截图空白）
  await waitForAllImages(el);

  // 2. 修复 blob:// → data: URL
  const restore = await fixBlobImages(el);

  try {
    // 3. 再等一帧确保布局稳定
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

    // 裁切为正方形缩略图
    return await cropToSquare(pngDataUrl);
  } catch (e) {
    console.error("[generateOutfitThumbnail] 截图失败:", e);
    return "";
  } finally {
    restore();
  }
}

/**
 * @deprecated 使用 generateOutfitThumbnail 替代。
 * 保留此别名以兼容遗留调用方。
 */
export const captureOutfitThumbnail = generateOutfitThumbnail;
