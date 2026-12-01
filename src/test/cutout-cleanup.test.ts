import { describe, expect, it } from "vitest";
import { removeCutoutSpecks } from "@/lib/cutoutCleanup";

function fixture() {
  const width = 200;
  const rgba = new Uint8ClampedArray(width * width * 4);
  const paint = (x: number, y: number, w: number, h: number, alpha = 255) => {
    for (let row = y; row < y + h; row++) {
      for (let col = x; col < x + w; col++) {
        rgba.set([180, 190, 200, alpha], (row * width + col) * 4);
      }
    }
  };
  return { width, rgba, paint };
}

describe("抠图碎点清理", () => {
  it("清除孤立背景碎点并完整保留衣物像素与内部透明孔洞", () => {
    const { width, rgba, paint } = fixture();
    paint(30, 30, 100, 100);
    rgba[(80 * width + 80) * 4 + 3] = 0;
    paint(3, 3, 2, 2);
    const original = rgba.slice();
    expect(removeCutoutSpecks(rgba, width, width)).toBe(4);
    expect(rgba[(3 * width + 3) * 4 + 3]).toBe(0);
    for (let y = 30; y < 130; y++) {
      expect(rgba.slice((y * width + 30) * 4, (y * width + 130) * 4))
        .toEqual(original.slice((y * width + 30) * 4, (y * width + 130) * 4));
    }
  });

  it("保留分离的成双物品和配饰", () => {
    const { width, rgba, paint } = fixture();
    paint(20, 20, 50, 100);
    paint(100, 20, 50, 100);
    paint(170, 160, 5, 5);
    paint(2, 2, 1, 1);
    expect(removeCutoutSpecks(rgba, width, width)).toBe(1);
    expect(rgba[(20 * width + 100) * 4 + 3]).toBe(255);
    expect(rgba[(160 * width + 170) * 4 + 3]).toBe(255);
  });

  it("保留通过对角线相连的细线与低透明度边缘", () => {
    const { width, rgba, paint } = fixture();
    paint(30, 30, 100, 100);
    paint(29, 29, 1, 1, 1);
    paint(28, 28, 1, 1, 20);
    expect(removeCutoutSpecks(rgba, width, width)).toBe(0);
    expect(rgba[(29 * width + 29) * 4 + 3]).toBe(1);
    expect(rgba[(28 * width + 28) * 4 + 3]).toBe(20);
  });

  it("清除带半透明晕边的小碎点，保留衣物自身的晕边", () => {
    const { width, rgba, paint } = fixture();
    paint(30, 30, 100, 100);
    paint(29, 30, 1, 100, 2);
    paint(3, 3, 5, 5, 2);
    paint(5, 5, 1, 1);
    expect(removeCutoutSpecks(rgba, width, width)).toBe(25);
    expect(rgba[(3 * width + 3) * 4 + 3]).toBe(0);
    expect(rgba[(30 * width + 29) * 4 + 3]).toBe(2);
  });

  it("对大量碎片不做自动删除，留给手动清理", () => {
    const { width, rgba, paint } = fixture();
    paint(30, 30, 100, 100);
    for (let y = 0; y < 20; y += 2) {
      for (let x = 0; x < 24; x += 2) paint(x, y, 1, 1);
    }
    const original = rgba.slice();
    expect(removeCutoutSpecks(rgba, width, width)).toBe(0);
    expect(rgba).toEqual(original);
  });

  it("接受空透明图且拒绝尺寸不匹配", () => {
    expect(removeCutoutSpecks(new Uint8ClampedArray(16), 2, 2)).toBe(0);
    expect(() => removeCutoutSpecks(new Uint8ClampedArray(16), 3, 2)).toThrow("尺寸无效");
  });
});
