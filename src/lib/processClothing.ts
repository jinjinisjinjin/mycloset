/**
 * 衣服图片处理管线 — 录入衣橱前的完整预处理
 *
 * 双轨输出:
 *   透明 PNG → transparentUrl（换装引擎用，无白边）
 *   白底 PNG → imageUrl（衣橱列表/详情展示用）
 *
 * 流程:
 *   1. preprocessImage() — 缩放到 1200px 以内
 *   2. AI 抠图 (@imgly/background-removal) — 去背景, 透明 PNG
 *   3. bboxTrim() — 盒体紧凑裁剪，去掉透明留白
 *   4. normalizeTransparentCanvas() — 统一为 1024×1024 透明商品画布
 *   5. compositeOnWhite() — 合成同规格白底版本
 *   6. 返回 { transparentUrl, whiteBgUrl }
 *
 * 容错: AI 抠图失败 → flood fill 去白底 → bbox 裁剪
 */

import { Capacitor } from "@capacitor/core";
import { preprocessImage, rotateImage, rotateTransparentImage } from "./imagePreprocess";
import { removeWhiteBackground } from "./removeBg";
import { removeCutoutSpecks } from "./cutoutCleanup";

export interface ProcessResult {
  transparentUrl: string;
  whiteBgUrl: string;
  /** 未做 bbox 裁剪的 AI 蒙版，与 sourceUrl 像素坐标一致，供手动修复。 */
  rawTransparentUrl: string;
  /** AI 实际使用的预处理原图，手动“还原”从这里取回真实像素。 */
  sourceUrl: string;
}

export interface ProcessOptions {
  /** stage progress callback */
  onProgress?: (stage: string) => void;
  /** model download progress callback: (stage, loaded, total) */
  onModelProgress?: (stage: string, loaded: number, total: number) => void;
}

/**
 * 主入口：处理一张衣服图片
 */
export async function processClothingImage(
  dataUrl: string,
  options: ProcessOptions = {}
): Promise<ProcessResult> {
  const { onProgress } = options;

  // Step 1: 缩放
  onProgress?.("缩放");
  let preprocessed: string;
  try {
    preprocessed = await preprocessImage(dataUrl);
    console.log("[processClothing] preprocess done, len:", preprocessed.length);
  } catch (e) {
    console.error("[processClothing] preprocess failed:", e);
    preprocessed = dataUrl;
  }

  // Step 2: 抠图 (AI primary, flood fill fallback)
  let transparentUrl: string;
  try {
    onProgress?.("AI抠图");
    console.log("[processClothing] starting AI removeBackground...");
    transparentUrl = await aiRemoveBg(preprocessed, options.onModelProgress);
    await assertUsefulCutout(transparentUrl);
    try {
      transparentUrl = await improveWeakCutout(preprocessed, transparentUrl, options);
    } catch (qualityError) {
      console.warn("[processClothing] quality optimization skipped", qualityError);
    }
    console.log("[processClothing] AI removeBackground done, len:", transparentUrl.length);
  } catch (err) {
    console.warn("[processClothing] AI抠图失败，启用 flood fill 去白底", err);
    const aiFailureMessage = err instanceof Error ? err.message : String(err);
    try {
      onProgress?.("去白底");
      transparentUrl = await removeWhiteBackground(preprocessed, { tolerance: 55, minLightness: 20 });
      await assertUsefulCutout(transparentUrl);
      console.log("[processClothing] flood fill fallback done, len:", transparentUrl.length);
    } catch (fallbackErr) {
      console.error("[processClothing] flood fill 也失败", fallbackErr);
      // Never disguise the original photo as a successful cutout. The caller
      // will keep it in the upload queue and show an actionable retry error.
      const isModelNetworkFailure = /failed to fetch|network|load|fetch/i.test(aiFailureMessage);
      throw new Error(
        isModelNetworkFailure
          ? "抠图模型资源下载失败，请检查网络后重试"
          : "未能移除背景，请换用背景干净、与衣物反差明显的图片重试"
      );
    }
  }

  // Clean only tiny isolated remnants before cropping and manual mask repair.
  // Keep the original source pixels available to the manual restore brush.
  try {
    const image = await loadImage(transparentUrl);
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    if (removeCutoutSpecks(pixels.data, canvas.width, canvas.height) > 0) {
      context.putImageData(pixels, 0, 0);
      transparentUrl = canvas.toDataURL("image/png");
    }
  } catch (error) {
    console.warn("[processClothing] speck cleanup skipped", error);
  }

  // Step 3: bbox 紧凑裁剪
  onProgress?.("裁剪");
  let trimmed: string;
  try {
    trimmed = await bboxTrim(transparentUrl);
    console.log("[processClothing] bbox trim done, len:", trimmed.length);
  } catch {
    trimmed = transparentUrl;
  }

  // Step 4: 统一透明商品画布。固定画布与边距让「今日穿搭」中的单品
  // 视觉尺寸一致，同时保持原始宽高比，不拉伸衣物。
  onProgress?.("标准化");
  let normalized = trimmed;
  try {
    normalized = await normalizeTransparentCanvas(trimmed);
    console.log("[processClothing] transparent canvas normalized, len:", normalized.length);
  } catch (error) {
    console.warn("[processClothing] transparent normalization failed, using trimmed image", error);
  }

  // Step 5: 合成白底版
  onProgress?.("白底");
  let whiteBgUrl: string;
  try {
    whiteBgUrl = await compositeOnWhite(normalized);
    console.log("[processClothing] composite on white done, len:", whiteBgUrl.length);
  } catch {
    whiteBgUrl = normalized;
  }

  return {
    transparentUrl: normalized,
    whiteBgUrl,
    rawTransparentUrl: transparentUrl,
    sourceUrl: preprocessed,
  };
}

type CutoutQuality = {
  score: number;
  needsRetry: boolean;
  foregroundRatio: number;
  borderRatio: number;
  significantComponents: number;
};

/**
 * Lightweight local quality gate. It does not try to understand clothing;
 * it only spots common failure signatures: almost the whole crop being kept,
 * foreground glued to the frame, or several large disconnected remnants.
 */
async function analyzeCutoutQuality(dataUrl: string): Promise<CutoutQuality> {
  const image = await loadImage(dataUrl);
  const maxSide = 192;
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, width, height);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const mask = new Uint8Array(width * height);
  let foreground = 0;
  let borderForeground = 0;
  let borderPixels = 0;
  const borderWidth = Math.max(2, Math.round(Math.min(width, height) * 0.025));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const isForeground = rgba[index * 4 + 3] > 24;
      mask[index] = isForeground ? 1 : 0;
      if (isForeground) foreground++;
      const isBorder = x < borderWidth || y < borderWidth || x >= width - borderWidth || y >= height - borderWidth;
      if (isBorder) {
        borderPixels++;
        if (isForeground) borderForeground++;
      }
    }
  }

  const foregroundRatio = foreground / Math.max(1, width * height);
  const borderRatio = borderForeground / Math.max(1, borderPixels);
  const visited = new Uint8Array(mask.length);
  const componentSizes: number[] = [];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || visited[start]) continue;
    visited[start] = 1;
    stack.push(start);
    let size = 0;
    while (stack.length) {
      const current = stack.pop()!;
      size++;
      const x = current % width;
      const y = Math.floor(current / width);
      const neighbours = [current - 1, current + 1, current - width, current + width];
      for (let n = 0; n < neighbours.length; n++) {
        const next = neighbours[n];
        if (next < 0 || next >= mask.length || visited[next] || !mask[next]) continue;
        const nx = next % width;
        const ny = Math.floor(next / width);
        if (Math.abs(nx - x) + Math.abs(ny - y) !== 1) continue;
        visited[next] = 1;
        stack.push(next);
      }
    }
    componentSizes.push(size);
  }
  componentSizes.sort((a, b) => b - a);
  const significantComponents = componentSizes.filter((size) => size >= Math.max(24, foreground * 0.035)).length;
  const largestShare = foreground > 0 ? (componentSizes[0] || 0) / foreground : 0;

  let score = 100;
  if (foregroundRatio > 0.78) score -= 45;
  else if (foregroundRatio > 0.68) score -= 24;
  else if (foregroundRatio < 0.025) score -= 50;
  else if (foregroundRatio < 0.06) score -= 18;
  score -= Math.min(35, borderRatio * 70);
  score -= Math.max(0, significantComponents - 1) * 9;
  if (largestShare < 0.55) score -= 18;
  score = Math.max(0, Math.round(score));

  return {
    score,
    needsRetry: score < 68 || foregroundRatio > 0.72 || borderRatio > 0.28 || significantComponents >= 4,
    foregroundRatio,
    borderRatio,
    significantComponents,
  };
}

async function improveWeakCutout(
  sourceUrl: string,
  initialUrl: string,
  options: ProcessOptions
): Promise<string> {
  let bestUrl = initialUrl;
  let bestQuality = await analyzeCutoutQuality(initialUrl);
  console.info("[processClothing] cutout quality", bestQuality);
  if (!bestQuality.needsRetry) return bestUrl;

  options.onProgress?.("智能优化");
  for (const degrees of [90, -90] as const) {
    try {
      const rotatedSource = await rotateImage(sourceUrl, degrees);
      const rotatedCutout = await aiRemoveBg(rotatedSource, options.onModelProgress);
      await assertUsefulCutout(rotatedCutout);
      const restoredCutout = await rotateTransparentImage(rotatedCutout, -degrees);
      const quality = await analyzeCutoutQuality(restoredCutout);
      console.info(`[processClothing] rotated ${degrees} quality`, quality);
      if (quality.score > bestQuality.score) {
        bestQuality = quality;
        bestUrl = restoredCutout;
      }
      if (!quality.needsRetry && quality.score >= 82) break;
    } catch (error) {
      console.warn(`[processClothing] rotated ${degrees} retry failed`, error);
    }
  }
  return bestUrl;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("无法读取抠图质量"));
    image.src = src;
  });
}

/**
 * 使用 @imgly/background-removal 做 AI 抠图 → 透明 PNG
 * 使用备份版验证过的 v1.7.0 isnet_quint8 模型。
 *
 * onModelProgress: (stage, loaded, total) — 模型下载进度回调
 */
async function aiRemoveBg(
  dataUrl: string,
  onModelProgress?: (stage: string, loaded: number, total: number) => void
): Promise<string> {
  console.info("[processClothing] model v1.7.0 / isnet_quint8");
  const { removeBackground } = await import("@imgly/background-removal");
  const native = Capacitor.isNativePlatform();
  let blob: Blob;
  if (native) {
    // Avoid the library's OffscreenCanvas/ImageBitmap codec on native WebViews.
    // Pass actual decoded pixels through its documented raw RGBA codec instead.
    const image = await loadImage(dataUrl);
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    blob = new Blob([pixels.data], { type: `image/x-rgba8;width=${canvas.width};height=${canvas.height}` });
  } else {
    blob = await (await fetch(dataUrl)).blob();
  }

  const resultBlob = await removeBackground(blob, {
    publicPath: import.meta.env.VITE_IMGLY_ASSET_PATH || new URL("./imgly-model/", document.baseURI).href,
    device: "cpu",
    model: "isnet_quint8",
    output: { format: native ? "image/x-rgba8" : "image/png", quality: 1 },
    progress: (key, loaded, total) => {
      onModelProgress?.(key, loaded, total);
    },
  });

  if (native) {
    const width = Number(/width=(\d+)/.exec(resultBlob.type)?.[1]);
    const height = Number(/height=(\d+)/.exec(resultBlob.type)?.[1]);
    const pixels = new Uint8ClampedArray(await resultBlob.arrayBuffer());
    if (!width || !height || pixels.length !== width * height * 4) throw new Error("抠图结果尺寸无效，请重试");
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")!.putImageData(new ImageData(pixels, width, height), 0, 0);
    return canvas.toDataURL("image/png");
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(resultBlob);
  });
}

/**
 * A failed model/flood-fill used to return the original opaque photo, which
 * looked like a successful result. Require a meaningful number of transparent
 * pixels before allowing the image into the wardrobe.
 */
export function hasUsefulTransparency(
  alphaValues: ArrayLike<number>,
  transparentThreshold = 0.01
): boolean {
  if (alphaValues.length === 0) return false;
  let transparent = 0;
  for (let index = 0; index < alphaValues.length; index++) {
    if (alphaValues[index] < 245) transparent++;
  }
  return transparent / alphaValues.length >= transparentThreshold;
}

function assertUsefulCutout(dataUrl: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const sampleSize = 256;
        const scale = Math.min(1, sampleSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("无法检查抠图结果");
        ctx.drawImage(img, 0, 0, width, height);
        const rgba = ctx.getImageData(0, 0, width, height).data;
        const alpha = new Uint8Array(width * height);
        for (let pixel = 0; pixel < alpha.length; pixel++) alpha[pixel] = rgba[pixel * 4 + 3];
        if (!hasUsefulTransparency(alpha)) {
          throw new Error("抠图结果没有透明背景");
        }
        resolve();
      } catch (error) {
        reject(error);
      }
    };
    img.onerror = () => reject(new Error("抠图结果无法读取"));
    img.src = dataUrl;
  });
}

/**
 * 盒体紧凑裁剪：找到非透明像素边界，裁掉四周留白
 */
export function bboxTrim(transparentDataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);

      const { data, width: w, height: h } = ctx.getImageData(0, 0, img.width, img.height);

      let top = h, bottom = 0, left = w, right = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const alpha = data[(y * w + x) * 4 + 3];
          if (alpha > 20) {
            if (y < top) top = y;
            if (y > bottom) bottom = y;
            if (x < left) left = x;
            if (x > right) right = x;
          }
        }
      }

      if (top > bottom || left > right) {
        resolve(transparentDataUrl);
        return;
      }

      const contentW = right - left + 1;
      const contentH = bottom - top + 1;

      const cropCanvas = document.createElement("canvas");
      cropCanvas.width = contentW;
      cropCanvas.height = contentH;
      const cropCtx = cropCanvas.getContext("2d")!;
      cropCtx.putImageData(ctx.getImageData(left, top, contentW, contentH), 0, 0);

      cropCanvas.toBlob((blob) => {
        if (blob) {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.readAsDataURL(blob);
        } else {
          resolve(cropCanvas.toDataURL("image/png"));
        }
      }, "image/png");
    };
    img.onerror = () => resolve(transparentDataUrl);
    img.src = transparentDataUrl;
  });
}

/**
 * 将透明 PNG 合成到纯白 1024×1024 画布上，用于衣橱展示
 */
export function normalizeTransparentCanvas(
  transparentDataUrl: string,
  size = 1024,
  contentRatio = 0.88
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const dest = document.createElement("canvas");
      dest.width = size;
      dest.height = size;
      const dctx = dest.getContext("2d");
      if (!dctx) {
        reject(new Error("透明画布创建失败"));
        return;
      }
      const scale = Math.min(
        (size * contentRatio) / img.width,
        (size * contentRatio) / img.height
      );
      const dw = Math.max(1, Math.round(img.width * scale));
      const dh = Math.max(1, Math.round(img.height * scale));
      const dx = Math.round((size - dw) / 2);
      const dy = Math.round((size - dh) / 2);
      dctx.drawImage(img, dx, dy, dw, dh);
      resolve(dest.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("透明图标准化失败"));
    img.src = transparentDataUrl;
  });
}

function compositeOnWhite(transparentDataUrl: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const dest = document.createElement("canvas");
      dest.width = 1024;
      dest.height = 1024;
      const dctx = dest.getContext("2d")!;
      dctx.fillStyle = "#FFFFFF";
      dctx.fillRect(0, 0, 1024, 1024);

      dctx.drawImage(img, 0, 0, 1024, 1024);
      resolve(dest.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("白底合成失败"));
    img.src = transparentDataUrl;
  });
}
