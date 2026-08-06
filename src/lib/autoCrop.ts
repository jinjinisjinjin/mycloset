/**
 * Pure client-side image auto-crop.
 * Scans pixel edges to trim surrounding pure-white/transparent padding.
 * No API calls, no AI reprocessing – runs in <5ms per image on typical hardware.
 *
 * Cache: in-memory Map<imageUrl, croppedDataURL> to avoid re-cropping.
 */
import { resolveImageSrc, LOCAL_PREFIX } from "@/lib/imageCache";

const cropCache = new Map<string, string>();

/** Detect if a pixel is "empty" – white or transparent background */
function isEmptyPixel(data: Uint8ClampedArray, idx: number, whiteThreshold = 250): boolean {
  const r = data[idx];
  const g = data[idx + 1];
  const b = data[idx + 2];
  const a = data[idx + 3];
  // Fully transparent
  if (a === 0) return true;
  // Near-white (common in product photos)
  if (a > 0 && r >= whiteThreshold && g >= whiteThreshold && b >= whiteThreshold) return true;
  return false;
}

function cropImageData(data: Uint8ClampedArray, width: number, height: number): {
  left: number; top: number; right: number; bottom: number;
} | null {
  let top = 0, bottom = height - 1, left = 0, right = width - 1;
  const stride = width * 4;

  // Scan top-down
  loopTop: for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isEmptyPixel(data, y * stride + x * 4)) {
        top = y;
        break loopTop;
      }
    }
  }

  // Scan bottom-up
  loopBottom: for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      if (!isEmptyPixel(data, y * stride + x * 4)) {
        bottom = y;
        break loopBottom;
      }
    }
  }

  // Scan left-right
  loopLeft: for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      if (!isEmptyPixel(data, y * stride + x * 4)) {
        left = x;
        break loopLeft;
      }
    }
  }

  // Scan right-left
  loopRight: for (let x = width - 1; x >= 0; x--) {
    for (let y = 0; y < height; y++) {
      if (!isEmptyPixel(data, y * stride + x * 4)) {
        right = x;
        break loopRight;
      }
    }
  }

  const contentW = right - left + 1;
  const contentH = bottom - top + 1;

  // Don't crop if it would remove >90% of the image (fully empty)
  if (contentW <= 0 || contentH <= 0) return null;
  // Don't crop if we're barely trimming (<5% on any side) – tiny gains, skip
  const trimRatio = (contentW * contentH) / (width * height);
  if (trimRatio > 0.92) return null;

  // Add small padding to prevent edge clipping (keep it tight to avoid visible background lines)
  const pad = Math.max(1, Math.round(Math.min(contentW, contentH) * 0.01));
  return {
    left: Math.max(0, left - pad),
    top: Math.max(0, top - pad),
    right: Math.min(width - 1, right + pad),
    bottom: Math.min(height - 1, bottom + pad),
  };
}

/**
 * Auto-crop an image URL, returning a cropped data URL.
 * Results cached in-memory per URL – subsequent calls return instantly.
 * 支持本地引用 `local://`（未登录用户图片存 IndexedDB）。
 */
export function autoCropImage(imageUrl: string): Promise<string> {
  const cached = cropCache.get(imageUrl);
  if (cached) return Promise.resolve(cached);

  return new Promise((resolve) => {
    // 解析本地引用（local:// → IndexedDB Blob 的 ObjectURL），否则用原 URL
    resolveImageSrc(imageUrl).then((resolvedSrc) => {
      if (resolvedSrc.startsWith(LOCAL_PREFIX)) { resolve(imageUrl); return; }

      const img = new Image();
      if (!resolvedSrc.startsWith("blob:")) img.crossOrigin = "anonymous"; // blob: 同源无需跨域

      const fallback = () => {
        cropCache.set(imageUrl, imageUrl);
        resolve(imageUrl);
      };

      img.onerror = fallback;
      img.onload = () => {
        try {
          const w = img.naturalWidth;
          const h = img.naturalHeight;
          if (w < 20 || h < 20) { fallback(); return; }

          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) { fallback(); return; }

          ctx.drawImage(img, 0, 0);
          const imageData = ctx.getImageData(0, 0, w, h);
          const bounds = cropImageData(imageData.data, w, h);

          if (!bounds) { fallback(); return; }

          const cw = bounds.right - bounds.left + 1;
          const ch = bounds.bottom - bounds.top + 1;

          const outCanvas = document.createElement("canvas");
          outCanvas.width = cw;
          outCanvas.height = ch;
          const outCtx = outCanvas.getContext("2d");
          if (!outCtx) { fallback(); return; }

          outCtx.drawImage(canvas, bounds.left, bounds.top, cw, ch, 0, 0, cw, ch);
          const cropped = outCanvas.toDataURL("image/png");
          cropCache.set(imageUrl, cropped);
          if (resolvedSrc.startsWith("blob:")) URL.revokeObjectURL(resolvedSrc);
          resolve(cropped);
        } catch {
          fallback();
        }
      };

      img.src = resolvedSrc;
    });
  });
}

/** Clear cache – call after wardrobe batch loads if memory matters */
export function clearCropCache() {
  cropCache.clear();
}
