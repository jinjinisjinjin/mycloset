/**
 * Pre-process uploaded clothing images before sending to AI:
 * 1. FIX EXIF orientation — phone photos carry an Orientation tag that <img>
 *    auto-applies on preview but Canvas drawImage ignores, so they get baked
 *    upside-down / sideways. We normalize orientation up front (free, local).
 * 2. Immediately scale down to safe dimensions (prevents WASM OOM with phone photos)
 * 3. Compress to reasonable size for faster upload
 *
 * ⚠️ 之前先创建全尺寸 canvas 再做裁剪检测 → 手机 12MP 照片分配 ~48MB 内存 → OOM 崩溃
 * 现在改为：立即缩放到安全尺寸，再处理。
 *
 * 输出经 canvas 重新编码，不含 EXIF，因此下游（抠图 / 裁剪 / 今日穿搭画布）不会再被
 * Orientation 标记二次旋转。这正是用户上传手机实拍衣物照片「倒着 / 斜着」的根因修复。
 */

import { Capacitor } from "@capacitor/core";

const MAX_DIMENSION = 1200; // max width or height after processing (lower for WASM stability)
const JPEG_QUALITY = 0.88;

/**
 * Load an image source with EXIF orientation already baked into pixels.
 * Uses createImageBitmap({ imageOrientation: 'from-image' }) when available
 * (modern browsers / WebViews) and falls back to a plain <img> otherwise.
 * Returns a CanvasImageSource plus its natural dimensions.
 */
async function loadOrientedSource(
  dataUrl: string
): Promise<{ source: CanvasImageSource; width: number; height: number }> {
  // Primary path: auto-orient via createImageBitmap (no extra dependency, fully local)
  try {
    if (!Capacitor.isNativePlatform() && typeof createImageBitmap === "function") {
      const blob = await (await fetch(dataUrl)).blob();
      const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height };
    }
  } catch (e) {
    console.warn("[imagePreprocess] auto-orient failed, falling back to plain <img>:", e);
  }
  // Modern Android WebView auto-orients <img>. Keep this decode on native:
  // parallel ImageBitmap decoding on some Huawei WebViews corrupts canvas pixels.
  return await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ source: img, width: img.width, height: img.height });
    img.onerror = () => reject(new Error("image load failed"));
    img.src = dataUrl;
  });
}

/**
 * Pre-process a single image:
 * 1. Normalize EXIF orientation if the browser supports createImageBitmap
 * 2. Scale to safe dimensions (≤1200px)
 * 3. Return as JPEG data URL
 *
 * 保持跟旧版一致：失败时回退到 300×300 小图，绝不直接返回原图（避免大原图撑爆 AI WASM）。
 */
export async function preprocessImage(dataUrl: string): Promise<string> {
  try {
    const { source, width: naturalW, height: naturalH } = await loadOrientedSource(dataUrl);

    let w = naturalW;
    let h = naturalH;
    if (w > MAX_DIMENSION || h > MAX_DIMENSION) {
      const scale = MAX_DIMENSION / Math.max(w, h);
      w = Math.round(w * scale);
      h = Math.round(h * scale);
    }

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(source, 0, 0, w, h);

    const out = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    if (typeof ImageBitmap !== "undefined" && source instanceof ImageBitmap) source.close();
    console.log(`[imagePreprocess] OK ${naturalW}×${naturalH} → ${w}×${h}`);
    return out;
  } catch (e) {
    console.warn("[imagePreprocess] primary path failed, trying legacy fallback:", e);
  }

  // Legacy fallback: plain <img> + small canvas (matches old behavior that worked before)
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let w = img.width;
        let h = img.height;
        if (w > MAX_DIMENSION || h > MAX_DIMENSION) {
          const scale = MAX_DIMENSION / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0, w, h);
        console.log(`[imagePreprocess] legacy fallback OK ${img.width}×${img.height} → ${w}×${h}`);
        resolve(canvas.toDataURL("image/jpeg", JPEG_QUALITY));
      } catch (e) {
        console.error("[imagePreprocess] legacy fallback failed, tiny fallback:", e);
        try {
          const tiny = document.createElement("canvas");
          tiny.width = 300;
          tiny.height = 300;
          const tctx = tiny.getContext("2d")!;
          tctx.drawImage(img, 0, 0, 300, 300);
          resolve(tiny.toDataURL("image/jpeg", 0.7));
        } catch {
          console.error("[imagePreprocess] all fallbacks failed, returning original");
          resolve(dataUrl);
        }
      }
    };
    img.onerror = () => {
      console.error("[imagePreprocess] image load failed, returning original");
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

/**
 * Rotate an image by `deg` degrees clockwise (free, local, no dependency).
 *
 * Why this exists: EXIF auto-orient (above) only fixes the *whole-photo*
 * direction from camera metadata. It can NOT fix a clothing item that was
 * shot lying sideways / tilted inside the frame. This lets the user
 * straighten the item manually in the upload preview, BEFORE AI removal,
 * so the background cutout works on an upright garment.
 *
 * Returns a new JPEG data URL with the rotation baked into pixels
 * (no EXIF, no transparent corners for 90° multiples).
 */
export function rotateImage(dataUrl: string, deg: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const rad = (deg * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rad));
      const sin = Math.abs(Math.sin(rad));
      const w = img.width;
      const h = img.height;
      const nW = Math.round(w * cos + h * sin);
      const nH = Math.round(w * sin + h * cos);
      const canvas = document.createElement("canvas");
      canvas.width = nW;
      canvas.height = nH;
      const ctx = canvas.getContext("2d")!;
      // White background so off-axis rotation (non-90° tilt) has no transparent corners
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, nW, nH);
      ctx.translate(nW / 2, nH / 2);
      ctx.rotate(rad);
      ctx.drawImage(img, -w / 2, -h / 2);
      resolve(canvas.toDataURL("image/jpeg", 0.92));
    };
    img.onerror = () => reject(new Error("rotate failed"));
    img.src = dataUrl;
  });
}

/** Rotate an already-cut-out PNG without replacing its alpha channel. */
export function rotateTransparentImage(dataUrl: string, deg: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const rad = (deg * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rad));
      const sin = Math.abs(Math.sin(rad));
      const width = img.width;
      const height = img.height;
      const nextWidth = Math.round(width * cos + height * sin);
      const nextHeight = Math.round(width * sin + height * cos);
      const canvas = document.createElement("canvas");
      canvas.width = nextWidth;
      canvas.height = nextHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.clearRect(0, 0, nextWidth, nextHeight);
      ctx.translate(nextWidth / 2, nextHeight / 2);
      ctx.rotate(rad);
      ctx.drawImage(img, -width / 2, -height / 2);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("transparent rotate failed"));
    img.src = dataUrl;
  });
}

/**
 * Load an image element from a data URL (helper shared by perspective transform).
 */
export function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image load failed"));
    img.src = dataUrl;
  });
}

/**
 * Perspective (trapezoid) correction — pure front-end, zero dependency, free.
 *
 * Why this exists: when a user shoots a garment from an angle (phone tilted
 * looking down), the item becomes a trapezoid (narrow top / wide bottom or
 * vice-versa). A plain 90° rotation CANNOT fix this — rotation only turns the
 * whole image; the trapezoid stays a trapezoid. We need a 4-point perspective
 * transform (homography) that "pulls" the tilted quad back into a flat rectangle.
 *
 * @param srcDataUrl  the source image (any orientation; pass it AFTER EXIF +
 *                    rotation so the garment is already upright-ish)
 * @param srcPoints   the 4 garment corners in NATURAL-PIXEL coords, order:
 *                    top-left, top-right, bottom-right, bottom-left
 * @param dstSize     optional forced output size; defaults to the bounding box
 *                    of srcPoints (so the result keeps the item's true aspect)
 * @returns           a new transparent PNG data URL of the flattened rectangle
 */
export async function perspectiveTransform(
  srcDataUrl: string,
  srcPoints: { x: number; y: number }[],
  dstSize?: { w: number; h: number }
): Promise<string> {
  if (srcPoints.length !== 4) throw new Error("perspectiveTransform needs exactly 4 points");

  const img = await loadImageElement(srcDataUrl);
  const sw = img.width;
  const sh = img.height;

  // Clamp source points to image bounds
  const p = srcPoints.map((pt) => ({
    x: Math.max(0, Math.min(sw - 1, pt.x)),
    y: Math.max(0, Math.min(sh - 1, pt.y)),
  }));

  validatePerspectivePoints(p, sw, sh);

  // Estimate the flattened size from opposite edge lengths. Using the raw
  // bounding box here exaggerates skew and can stretch a garment unnaturally.
  const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);
  let dstW = dstSize?.w ?? Math.round((distance(p[0], p[1]) + distance(p[3], p[2])) / 2);
  let dstH = dstSize?.h ?? Math.round((distance(p[0], p[3]) + distance(p[1], p[2])) / 2);
  dstW = Math.max(1, dstW);
  dstH = Math.max(1, dstH);

  // Cap output dimension for speed (one-shot user action, not hot path)
  const MAX_DIM = 1200;
  const longest = Math.max(dstW, dstH);
  if (longest > MAX_DIM) {
    const s = MAX_DIM / longest;
    dstW = Math.round(dstW * s);
    dstH = Math.round(dstH * s);
  }

  // Solve homography H mapping destination pixel -> source pixel.
  // dst corners: TL(0,0) TR(W,0) BR(W,H) BL(0,H); src corners: p[0..3].
  const dstCorners = [
    { x: 0, y: 0 },
    { x: dstW, y: 0 },
    { x: dstW, y: dstH },
    { x: 0, y: dstH },
  ];
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const xt = dstCorners[i].x;
    const yt = dstCorners[i].y;
    const xs_ = p[i].x;
    const ys_ = p[i].y;
    A.push([xt, yt, 1, 0, 0, 0, -xt * xs_, -yt * xs_]);
    b.push(xs_);
    A.push([0, 0, 0, xt, yt, 1, -xt * ys_, -yt * ys_]);
    b.push(ys_);
  }
  const hMat = solve8x8(A, b); // [a,b,c,d,e,f,g,h]
  if (hMat.some((value) => !Number.isFinite(value))) {
    throw new Error("透视矩阵计算失败，请重新调整四个角点");
  }
  const [a, b2, c, d, e2, f, g, hCoef] = hMat;

  // Read source pixels once
  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = sw;
  srcCanvas.height = sh;
  const sctx = srcCanvas.getContext("2d")!;
  sctx.drawImage(img, 0, 0);
  const srcData = sctx.getImageData(0, 0, sw, sh).data;

  const out = document.createElement("canvas");
  out.width = dstW;
  out.height = dstH;
  const octx = out.getContext("2d")!;
  const outData = octx.createImageData(dstW, dstH);
  const od = outData.data;

  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      const denom = g * x + hCoef * y + 1;
      if (!Number.isFinite(denom) || Math.abs(denom) < 1e-8) {
        throw new Error("透视参数异常，请重新调整四个角点");
      }
      const sx = (a * x + b2 * y + c) / denom;
      const sy = (d * x + e2 * y + f) / denom;
      const [r, gg, bl, al] = bilinear(srcData, sw, sh, sx, sy);
      const idx = (y * dstW + x) * 4;
      od[idx] = r;
      od[idx + 1] = gg;
      od[idx + 2] = bl;
      od[idx + 3] = al;
    }
  }
  octx.putImageData(outData, 0, 0);
  // PNG is required because perspective correction can run after background
  // removal; JPEG would replace the transparent background with black/white.
  return out.toDataURL("image/png");
}

/**
 * Guard against crossed, tiny or extremely stretched quadrilaterals before
 * allocating the output canvas. Point order must be TL, TR, BR, BL.
 */
export function validatePerspectivePoints(
  points: { x: number; y: number }[],
  imageWidth: number,
  imageHeight: number
): void {
  if (points.length !== 4) throw new Error("需要四个角点");

  const cross = (
    a: { x: number; y: number },
    b: { x: number; y: number },
    c: { x: number; y: number }
  ) => (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  const turns = points.map((point, index) =>
    cross(point, points[(index + 1) % 4], points[(index + 2) % 4])
  );
  const allClockwise = turns.every((value) => value > 0);
  const allCounterClockwise = turns.every((value) => value < 0);
  if (!allClockwise && !allCounterClockwise) {
    throw new Error("四条边不能交叉，请按照衣物四周重新放置角点");
  }

  const area = Math.abs(points.reduce((sum, point, index) => {
    const next = points[(index + 1) % 4];
    return sum + point.x * next.y - next.x * point.y;
  }, 0) / 2);
  if (area < imageWidth * imageHeight * 0.015) {
    throw new Error("选择区域太小，请将四个角点放到衣物外缘");
  }

  const edges = points.map((point, index) => {
    const next = points[(index + 1) % 4];
    return Math.hypot(point.x - next.x, point.y - next.y);
  });
  if (Math.min(...edges) < Math.min(imageWidth, imageHeight) * 0.03) {
    throw new Error("相邻角点距离太近，请重新调整");
  }

  const widthRatio = Math.max(edges[0], edges[2]) / Math.min(edges[0], edges[2]);
  const heightRatio = Math.max(edges[1], edges[3]) / Math.min(edges[1], edges[3]);
  if (widthRatio > 4 || heightRatio > 4) {
    throw new Error("拉伸幅度过大，请确认四个角点是否放置正确");
  }
}

/** Solve an 8x8 linear system via Gaussian elimination with partial pivoting. */
function solve8x8(A: number[][], b: number[]): number[] {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    }
    [M[col], M[piv]] = [M[piv], M[col]];
    const div = M[col][col];
    if (Math.abs(div) < 1e-12) {
      throw new Error("四个角点无法形成有效透视区域");
    }
    for (let c = col; c <= n; c++) M[col][c] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (factor !== 0) {
        for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
      }
    }
  }
  return M.map((row) => row[n]);
}

/** Bilinear sample of RGBA pixels; returns white outside the image. */
function bilinear(
  data: Uint8ClampedArray,
  sw: number,
  sh: number,
  x: number,
  y: number
): [number, number, number, number] {
  if (x < 0 || y < 0 || x > sw - 1 || y > sh - 1) return [255, 255, 255, 255];
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, sw - 1);
  const y1 = Math.min(y0 + 1, sh - 1);
  const fx = x - x0;
  const fy = y - y0;
  const i00 = (y0 * sw + x0) * 4;
  const i10 = (y0 * sw + x1) * 4;
  const i01 = (y1 * sw + x0) * 4;
  const i11 = (y1 * sw + x1) * 4;
  const lerp = (v0: number, v1: number, t: number) => v0 + (v1 - v0) * t;
  const r = lerp(lerp(data[i00], data[i10], fx), lerp(data[i01], data[i11], fx), fy);
  const g = lerp(lerp(data[i00 + 1], data[i10 + 1], fx), lerp(data[i01 + 1], data[i11 + 1], fx), fy);
  const bl = lerp(lerp(data[i00 + 2], data[i10 + 2], fx), lerp(data[i01 + 2], data[i11 + 2], fx), fy);
  const al = lerp(lerp(data[i00 + 3], data[i10 + 3], fx), lerp(data[i01 + 3], data[i11 + 3], fx), fy);
  return [r, g, bl, al];
}
