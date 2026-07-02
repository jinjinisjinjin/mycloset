/**
 * Flood-fill 去白底 — 从图像四边向内填充，去掉白色/浅灰背景。
 *
 * 策略：
 *  1. 从四边出发，广度优先 flood fill
 *  2. 碰到非白/非灰像素（即衣服本体）停止
 *  3. 被填充的像素 → alpha = 0
 *  4. 返回透明 PNG
 *
 * 可调参数：
 *  - tolerance: 颜色距离阈值 (0-255)，默认 40。越大去得越狠，越小越保守。
 */

export interface RemoveBgOptions {
  /** 颜色距离阈值 (0-255)，默认 40 */
  tolerance?: number;
  /** 最低亮度，低于此值的像素不会被当做背景 (0-255)，默认 30 */
  minLightness?: number;
}

/**
 * 移除白色/浅灰背景，返回 PNG data URL。
 */
export function removeWhiteBackground(
  dataUrl: string,
  options: RemoveBgOptions = {}
): Promise<string> {
  const { tolerance = 60, minLightness = 25 } = options;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.width;
      const h = img.height;

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);

      const imageData = ctx.getImageData(0, 0, w, h);
      const { data } = imageData;

      // ── BFS flood fill from all 4 edges ──
      const visited = new Uint8Array(w * h);
      const queue: [number, number][] = [];

      const idx = (x: number, y: number) => y * w + x;

      // 判断像素是否为"背景"（白色/浅灰/近白）
      const isBGPixel = (px: number, py: number): boolean => {
        const i = (py * w + px) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
        if (a < 128) return false; // 已透明，跳过
        const avg = (r + g + b) / 3;
        if (avg < minLightness) return false; // 太暗，是衣服的一部分
        // 颜色与纯白(255,255,255)的距离
        const dist = Math.sqrt((r - 255) ** 2 + (g - 255) ** 2 + (b - 255) ** 2);
        return dist <= tolerance;
      };

      // 从四边种子点开始
      for (let x = 0; x < w; x++) {
        if (isBGPixel(x, 0)) { visited[idx(x, 0)] = 1; queue.push([x, 0]); }
        if (isBGPixel(x, h - 1)) { visited[idx(x, h - 1)] = 1; queue.push([x, h - 1]); }
      }
      for (let y = 0; y < h; y++) {
        if (isBGPixel(0, y)) { visited[idx(0, y)] = 1; queue.push([0, y]); }
        if (isBGPixel(w - 1, y)) { visited[idx(w - 1, y)] = 1; queue.push([w - 1, y]); }
      }

      // BFS
      let head = 0;
      while (head < queue.length) {
        const [cx, cy] = queue[head++];
        // 将该像素变透明
        const ci = (cy * w + cx) * 4;
        data[ci + 3] = 0;

        // 四邻域
        const neighbors: [number, number][] = [
          [cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const ni = idx(nx, ny);
          if (visited[ni]) continue;
          if (!isBGPixel(nx, ny)) continue;
          visited[ni] = 1;
          queue.push([nx, ny]);
        }
      }

      // 额外处理：把"孤岛"白洞也透明化（衣服内部的白色区域）
      // 简单策略：对所有未被 visited 但仍为白色背景的像素，如果四周有 visited 像素则也变透明
      // 这能处理衣领/袖口内的白洞
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = idx(x, y);
          if (visited[i]) continue;
          const pi = i * 4;
          if (data[pi + 3] < 128) continue;
          const r = data[pi], g = data[pi + 1], b = data[pi + 2];
          const avg = (r + g + b) / 3;
          if (avg < minLightness) continue;
          const dist = Math.sqrt((r - 255) ** 2 + (g - 255) ** 2 + (b - 255) ** 2);
          if (dist <= tolerance) {
            // 检查是否有 visited 邻居
            const hasVisibleNeighbor =
              !visited[idx(x - 1, y)] || !visited[idx(x + 1, y)] ||
              !visited[idx(x, y - 1)] || !visited[idx(x, y + 1)];
            // 如果四周至少有一个是 visited（即背景区域），把当前像素也透明化
            if (visited[idx(x - 1, y)] || visited[idx(x + 1, y)] ||
                visited[idx(x, y - 1)] || visited[idx(x, y + 1)]) {
              data[pi + 3] = 0;
            }
          }
        }
      }

      ctx.putImageData(imageData, 0, 0);

      // 尝试用 toBlob 保持 PNG 透明通道
      canvas.toBlob((blob) => {
        if (blob) {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.readAsDataURL(blob);
        } else {
          // fallback
          resolve(canvas.toDataURL("image/png"));
        }
      }, "image/png");
    };

    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
