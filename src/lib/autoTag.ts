// 前端调用层：把抠图后的衣物图发给 auto-tag-image Edge Function，
// 并对返回的标签做「归一化」（映射到现有枚举），供上传确认页预填。
//
// 设计要点：
//  - 智谱看到的应是白底 RGB 图，避免把透明区误判为黑/杂色，
//    所以发送前先在本地把透明 PNG 合成到白底并缩到 512px（减小请求体）。
//  - 枚举归一化放在前端（枚举定义在 store.ts），Edge Function 只返回模型原始 JSON。

import { sb } from "@/lib/supabase";
import {
  WARDROBE_CATEGORIES,
  ALL_COLORS,
  COLOR_TAGS,
  DEFAULT_OUTFIT_STYLES,
  DEFAULT_MATERIALS,
} from "@/lib/store";

export interface AutoTags {
  category?: string;
  color?: string;
  colorGroup?: string;
  style: string[];
  season: string[];
  material: string[];
  tags: string[];
}

/** 把透明 PNG 合成到白底 + 缩放，得到模型友好的 RGB dataUrl */
async function toWhiteBgDataUrl(
  transparentDataUrl: string,
  maxSide = 512
): Promise<string> {
  const img = await loadImage(transparentDataUrl);
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL("image/png");
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("无法加载图片"));
    img.src = src;
  });
}

/** 模糊匹配到枚举最近值（精确 / 大小写 / 包含） */
function nearest(
  value: string,
  candidates: readonly string[]
): string | undefined {
  const v = (value || "").trim();
  if (!v) return undefined;
  if ((candidates as readonly string[]).includes(v)) return v;
  const lower = v.toLowerCase();
  const exact = candidates.find((c) => c.toLowerCase() === lower);
  if (exact) return exact;
  const contains = candidates.find(
    (c) => v.includes(c) || c.includes(v)
  );
  if (contains) return contains;
  return undefined;
}

/** 把模型原始结果归一化到现有枚举 */
export function normalize(raw: Record<string, unknown> | null | undefined): AutoTags {
  const category =
    nearest(String(raw?.category ?? ""), WARDROBE_CATEGORIES) ?? "其他";
  const color = nearest(String(raw?.color ?? ""), ALL_COLORS) ?? "其他";
  const colorGroup = color ? COLOR_TAGS[color] : undefined;

  const style = Array.isArray(raw?.style)
    ? (raw!.style as string[])
        .map((s) => nearest(s, DEFAULT_OUTFIT_STYLES))
        .filter(Boolean)
    : [];
  const material = Array.isArray(raw?.material)
    ? (raw!.material as string[])
        .map((m) => nearest(m, DEFAULT_MATERIALS))
        .filter(Boolean)
    : [];
  const season = Array.isArray(raw?.season)
    ? (raw!.season as string[])
        .map((s) => String(s).trim())
        .filter((s) => ["春", "夏", "秋", "冬", "四季"].includes(s))
    : [];
  const tags = Array.isArray(raw?.tags)
    ? (raw!.tags as string[])
        .map((t) => String(t).trim())
        .filter(Boolean)
        .slice(0, 12)
    : [];

  return {
    category,
    color,
    colorGroup,
    style: style as string[],
    season,
    material: material as string[],
    tags,
  };
}

/**
 * 主入口：识别一张（已抠图的透明）衣物图。
 * 返回归一化后的标签，可直接 setState 进上传确认表单。
 */
export async function autoTagImage(transparentDataUrl: string): Promise<AutoTags> {
  const image = await toWhiteBgDataUrl(transparentDataUrl);
  const { data, error } = await sb.functions.invoke("auto-tag-image", {
    timeout: 20000,
    body: { image },
  });
  if (error) {
    throw new Error(error.message || "调用 auto-tag-image 失败");
  }
  const raw = (data as Record<string, unknown> | null)?.tags ?? data;
  return normalize(raw as Record<string, unknown> | null);
}
