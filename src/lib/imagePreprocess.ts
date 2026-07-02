/**
 * Pre-process uploaded clothing images before sending to AI:
 * 1. IMMEDIATELY scale down to safe dimensions (prevents WASM OOM with phone photos)
 * 2. Compress to reasonable size for faster upload
 *
 * ⚠️ 之前先创建全尺寸 canvas 再做裁剪检测 → 手机 12MP 照片分配 ~48MB 内存 → OOM 崩溃
 * 现在改为：立即缩放到安全尺寸，再处理。
 */

const MAX_DIMENSION = 1200; // max width or height after processing (lower for WASM stability)
const JPEG_QUALITY = 0.88;

/**
 * Pre-process a single image:
 * 1. Load image
 * 2. Immediately scale to safe dimensions (≤1200px)
 * 3. Return as JPEG data URL
 */
export function preprocessImage(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const naturalW = img.width;
        const naturalH = img.height;

        // Always scale down FIRST — never create a full-size canvas for 12MP+ photos
        let w = naturalW;
        let h = naturalH;
        if (w > MAX_DIMENSION || h > MAX_DIMENSION) {
          const scale = MAX_DIMENSION / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
          console.log(
            `[imagePreprocess] Scaled ${naturalW}×${naturalH} → ${w}×${h} (${((w * h) / (naturalW * naturalH) * 100).toFixed(0)}% pixels)`
          );
        }

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0, w, h);

        resolve(canvas.toDataURL("image/jpeg", JPEG_QUALITY));
      } catch (e) {
        console.error("[imagePreprocess] scale failed:", e);
        // Last resort: ultra-tiny fallback
        try {
          const tiny = document.createElement("canvas");
          tiny.width = 300;
          tiny.height = 300;
          const tctx = tiny.getContext("2d")!;
          tctx.drawImage(img, 0, 0, 300, 300);
          resolve(tiny.toDataURL("image/jpeg", 0.7));
        } catch {
          // Absolute last resort: return original (may still crash but we tried)
          resolve(dataUrl);
        }
      }
    };

    img.onerror = () => {
      // If loading fails entirely, return original
      resolve(dataUrl);
    };

    img.src = dataUrl;
  });
}

/**
 * Pre-process an array of images in parallel.
 */
export function preprocessImages(dataUrls: string[]): Promise<string[]> {
  return Promise.all(dataUrls.map(preprocessImage));
}
