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

import { preprocessImage } from "./imagePreprocess";
import { removeWhiteBackground } from "./removeBg";

export interface ProcessResult {
  transparentUrl: string;
  whiteBgUrl: string;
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
    console.log("[processClothing] AI removeBackground done, len:", transparentUrl.length);
  } catch (err) {
    console.warn("[processClothing] AI抠图失败，启用 flood fill 去白底", err);
    try {
      onProgress?.("去白底");
      transparentUrl = await removeWhiteBackground(preprocessed, { tolerance: 55, minLightness: 20 });
      await assertUsefulCutout(transparentUrl);
      console.log("[processClothing] flood fill fallback done, len:", transparentUrl.length);
    } catch (fallbackErr) {
      console.error("[processClothing] flood fill 也失败", fallbackErr);
      // Never disguise the original photo as a successful cutout. The caller
      // will keep it in the upload queue and show an actionable retry error.
      throw new Error("未能移除背景，请确认本地抠图模型已加载后重试");
    }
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

  return { transparentUrl: normalized, whiteBgUrl };
}

/**
 * 使用 @imgly/background-removal 做 AI 抠图 → 透明 PNG
 * 模型: v1.4.5 small（量化模型，约 44MB）
 * 模型和 WASM 资源均由 public/imgly-model 本地提供。
 *
 * onModelProgress: (stage, loaded, total) — 模型下载进度回调
 */
async function aiRemoveBg(
  dataUrl: string,
  onModelProgress?: (stage: string, loaded: number, total: number) => void
): Promise<string> {
  console.info("[processClothing] local model v1.4.5 / small");
  const { removeBackground } = await import("@imgly/background-removal");
  const resp = await fetch(dataUrl);
  const blob = await resp.blob();

  const resultBlob = await removeBackground(blob, {
    // v1.4.5 "small" is the 44MB quantized model. All model/WASM chunks are
    // bundled under public/imgly-model, so runtime tests no longer depend on
    // staticimgly.com or another external CDN.
    publicPath: new URL("imgly-model/", document.baseURI).href,
    model: "small",
    device: "cpu",
    output: { format: "image/png", quality: 1 },
    progress: (key, loaded, total) => {
      onModelProgress?.(key, loaded, total);
    },
  });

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
  contentRatio = 0.82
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
