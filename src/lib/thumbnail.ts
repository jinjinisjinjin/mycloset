import { toPng } from "html-to-image";

/**
 * Shared outfit-canvas screenshot utility.
 * All callers (save / favorite / share) produce the same output.
 * Captures the element at its natural DOM size (auto width, auto height),
 * pixelRatio 2 for sharpness on Retina displays.
 */
const CAPTURE_PIXEL_RATIO = 2;

export async function captureOutfitThumbnail(): Promise<string> {
  const el = document.querySelector("[data-outfit-canvas]") as HTMLElement | null;
  if (!el) return "";
  try {
    // Small delay to ensure DOM layout is painted
    await new Promise(r => setTimeout(r, 100));
    const dataUrl = await toPng(el, {
      backgroundColor: "#ffffff",
      pixelRatio: CAPTURE_PIXEL_RATIO,
      // Let the element's natural layout decide dimensions
    });
    return dataUrl;
  } catch (e) {
    console.error("[captureOutfitThumbnail] toPng failed:", e);
    return "";
  }
}
