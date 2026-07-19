import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const pagesDirectory = resolve(process.cwd(), "src/pages");

describe("页面滚动策略", () => {
  it("普通 app-page 根容器不能使用 overflow-hidden", () => {
    const violations: string[] = [];

    for (const fileName of readdirSync(pagesDirectory)) {
      if (!fileName.endsWith(".tsx")) continue;
      const source = readFileSync(`${pagesDirectory}/${fileName}`, "utf8");
      const staticClassName = /className\s*=\s*["'`]([^"'`]*\bapp-page\b[^"'`]*)["'`]/g;

      for (const match of source.matchAll(staticClassName)) {
        if (match[1].includes("overflow-hidden") || match[1].includes("overflow-y-hidden")) {
          violations.push(`${fileName}: ${match[1]}`);
        }
      }
    }

    expect(violations, "固定画布请使用 app-scroll-surface，不要锁住普通页面根容器").toEqual([]);
  });

  it("衣橱上传流程不能跨 React 树 Portal 到 body", () => {
    const wardrobeSource = readFileSync(`${pagesDirectory}/Wardrobe.tsx`, "utf8");

    expect(wardrobeSource).not.toContain("createPortal");
    expect(wardrobeSource).toContain("data-wardrobe-upload-flow");
    expect(wardrobeSource).toContain("data-wardrobe-upload-shell");
    expect(wardrobeSource).toContain("wardrobe-upload-shell");
    expect(wardrobeSource).not.toContain('"fixed inset-0 z-[100] app-scroll-surface overflow-x-hidden');
  });

  it("上传图片处理链必须防止并发重入", () => {
    const wardrobeSource = readFileSync(`${pagesDirectory}/Wardrobe.tsx`, "utf8");

    expect(wardrobeSource).toContain("if (processingRunRef.current) return");
    expect(wardrobeSource).toContain("processingRunRef.current = true");
  });

  it("滚动兜底不能直接删除 React 管理的全屏节点", () => {
    const scrollLockSource = readFileSync(resolve(process.cwd(), "src/lib/scrollLock.ts"), "utf8");

    expect(scrollLockSource).not.toContain("releasePortalScrollInterference");
    expect(scrollLockSource).not.toMatch(/\.remove\(\)/);
  });
});
