/** Remove only tiny, disconnected model remnants; keep all substantial pieces. */
export function removeCutoutSpecks(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): number {
  const count = width * height;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 || rgba.length !== count * 4) {
    throw new Error("抠图像素尺寸无效");
  }

  const labels = new Int32Array(count);
  const queue = new Int32Array(count);
  const sizes = [0];
  const opacity = [0];
  let foreground = 0;
  let largest = 0;
  let largestOpacity = 0;
  for (let start = 0; start < count; start++) {
    if (labels[start] || rgba[start * 4 + 3] === 0) continue;
    const label = sizes.length;
    labels[start] = label;
    queue[0] = start;
    let head = 0;
    let tail = 1;
    let coverage = 0;
    while (head < tail) {
      const current = queue[head++];
      coverage += rgba[current * 4 + 3] / 255;
      const x = current % width;
      const y = Math.floor(current / width);
      // Eight neighbours keep diagonal threads and faint antialiased edges intact.
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const next = ny * width + nx;
          if (labels[next] || rgba[next * 4 + 3] === 0) continue;
          labels[next] = label;
          queue[tail++] = next;
        }
      }
    }
    sizes.push(tail);
    opacity.push(coverage);
    foreground += coverage;
    largest = Math.max(largest, tail);
    largestOpacity = Math.max(largestOpacity, coverage);
  }

  // Both bounds must hold. A second shoe, earring, strap or other sizable piece
  // is never dropped just because it is disconnected from the largest piece.
  const areaLimit = Math.min(Math.floor(count * 0.002), Math.floor(largest * 0.005));
  const opacityLimit = Math.min(count * 0.0005, largestOpacity * 0.0015);
  if (areaLimit < 1 || opacityLimit < 1) return 0;
  const discard = sizes.map((size, label) => label > 0 && size <= areaLimit && opacity[label] <= opacityLimit);
  const removable = opacity.reduce((sum, coverage, label) => sum + (discard[label] ? coverage : 0), 0);
  // Many separate fragments may be intentional detail. Leave ambiguous masks
  // to the existing manual erase/restore screen instead of guessing.
  if (removable === 0 || removable > foreground * 0.01) return 0;

  let removedPixels = 0;
  for (let i = 0; i < count; i++) {
    if (discard[labels[i]]) {
      rgba[i * 4 + 3] = 0;
      removedPixels++;
    }
  }
  return removedPixels;
}
