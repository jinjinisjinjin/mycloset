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
});
