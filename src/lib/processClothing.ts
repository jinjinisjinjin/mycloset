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
 *   4. compositeOnWhite() — 合成白底版本
 *   5. 返回 { transparentUrl, whiteBgUrl }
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
  const preprocessed = await preprocessImage(dataUrl);

  // Step 2: 抠图 (AI primary, flood fill fallback)
  let transparentUrl: string;
  try {
    onProgress?.("AI抠图");
    transparentUrl = await aiRemoveBg(preprocessed, options.onModelProgress);
  } catch (err) {
    console.warn("[processClothing] AI抠图失败，启用 flood fill 去白底", err);
    try {
      onProgress?.("去白底");
      transparentUrl = await removeWhiteBackground(preprocessed, { tolerance: 55, minLightness: 20 });
    } catch (fallbackErr) {
      console.error("[processClothing] flood fill 也失败", fallbackErr);
      // 最后兜底：返回预处理后的图（白底，无透明）
      return { transparentUrl: preprocessed, whiteBgUrl: preprocessed };
    }
  }

  // Step 3: bbox 紧凑裁剪
  onProgress?.("裁剪");
  let trimmed: string;
  try {
    trimmed = await bboxTrim(transparentUrl);
  } catch {
    trimmed = transparentUrl;
  }

  // Step 4: 合成白底版
  onProgress?.("白底");
  let whiteBgUrl: string;
  try {
    whiteBgUrl = await compositeOnWhite(trimmed);
  } catch {
    whiteBgUrl = trimmed;
  }

  return { transparentUrl: trimmed, whiteBgUrl };
}

/**
 * 使用 @imgly/background-removal 做 AI 抠图 → 透明 PNG
 * 模型: isnet_fp16（中等精度，~75MB）
 * 通过 jsdelivr CDN 加载模型资源，避免 staticimgly 路径问题。
 *
 * onModelProgress: (stage, loaded, total) — 模型下载进度回调
 */
async function aiRemoveBg(
  dataUrl: string,
  onModelProgress?: (stage: string, loaded: number, total: number) => void
): Promise<string> {
  const { removeBackground } = await import("@imgly/background-removal");
  const resp = await fetch(dataUrl);
  const blob = await resp.blob();

  const resultBlob = await removeBackground(blob, {
    model: "isnet_fp16",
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

      const maxRatio = 0.80;
      const scale = Math.min(
        (1024 * maxRatio) / img.width,
        (1024 * maxRatio) / img.height
      );
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = (1024 - dw) / 2;
      const dy = (1024 - dh) / 2;

      dctx.drawImage(img, dx, dy, dw, dh);
      resolve(dest.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("白底合成失败"));
    img.src = transparentDataUrl;
  });
}
