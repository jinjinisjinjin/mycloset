import { describe, expect, it } from "vitest";
import { validatePerspectivePoints } from "@/lib/imagePreprocess";
import { hasUsefulTransparency } from "@/lib/processClothing";

describe("四点透视校正保护", () => {
  it("接受正常梯形区域", () => {
    expect(() => validatePerspectivePoints([
      { x: 180, y: 100 },
      { x: 820, y: 130 },
      { x: 920, y: 900 },
      { x: 80, y: 880 },
    ], 1000, 1000)).not.toThrow();
  });

  it("拒绝交叉的四边形", () => {
    expect(() => validatePerspectivePoints([
      { x: 100, y: 100 },
      { x: 900, y: 900 },
      { x: 900, y: 100 },
      { x: 100, y: 900 },
    ], 1000, 1000)).toThrow("不能交叉");
  });

  it("拒绝过小的选择区域", () => {
    expect(() => validatePerspectivePoints([
      { x: 480, y: 480 },
      { x: 520, y: 480 },
      { x: 520, y: 520 },
      { x: 480, y: 520 },
    ], 1000, 1000)).toThrow("区域太小");
  });

  it("拒绝过度拉伸的对边", () => {
    expect(() => validatePerspectivePoints([
      { x: 450, y: 80 },
      { x: 550, y: 80 },
      { x: 950, y: 900 },
      { x: 50, y: 900 },
    ], 1000, 1000)).toThrow("拉伸幅度过大");
  });
});

describe("抠图结果校验", () => {
  it("拒绝完全不透明的整张原图", () => {
    expect(hasUsefulTransparency(new Uint8Array(100).fill(255))).toBe(false);
  });

  it("接受具有有效透明背景的抠图", () => {
    const alpha = new Uint8Array(100).fill(255);
    alpha.fill(0, 0, 20);
    expect(hasUsefulTransparency(alpha)).toBe(true);
  });

});
