// 前端调用层：把衣橱标签 + 天气 + 场合 + 风格偏好发给 recommend-outfit Edge Function，
// 用返回的 ids 映射回本地 ClothingItem，得到「真 AI」推荐结果。
//
// 设计要点：
//  - 只把衣橱的「标签摘要」发给后端（不含图片 url），减小请求体、保护隐私。
//  - 模型只返回衣橱中已有的 id，前端据此找回对应 ClothingItem 渲染卡片。
//  - 调用失败/超时由调用方（TodayOutfit）决定回退到旧规则 recommendOutfit。

import { sb } from "@/lib/supabase";
import type { ClothingItem } from "@/lib/store";
import { getGarmentRole } from "@/lib/outfitValidation";

export interface AiRecommendResult {
  items: ClothingItem[];
  reason: string;
}

/** 把衣橱压缩成发给模型的标签摘要（不含图片 URL） */
function simplify(wardrobe: ClothingItem[]) {
  return wardrobe.filter(Boolean).map((it) => ({
    id: it.id,
    category: it.category,
    subCategory: it.subCategory,
    garmentRole: getGarmentRole(it),
    color: it.color,
    colorGroup: it.colorGroup,
    season: it.season,
    material: it.material,
    tags: it.tags,
    name: it.name,
  }));
}

export interface RecommendOptions {
  temp: number;
  weatherCode: number;
  weatherText?: string;
  scene?: string;
  preference?: string;
}

/**
 * 主入口：调用 LLM 推荐一套搭配。
 * 成功返回 { items, reason }；失败/无结果抛错，由上层回退旧规则。
 */
export async function recommendOutfitLLM(
  wardrobe: ClothingItem[],
  opts: RecommendOptions,
): Promise<AiRecommendResult> {
  const list = wardrobe.filter(Boolean);
  if (list.length === 0) {
    throw new Error("衣橱为空");
  }
  const { data, error } = await sb.functions.invoke("recommend-outfit", {
    timeout: 20000,
    body: {
      wardrobe: simplify(list),
      temp: opts.temp,
      weather: opts.weatherText ?? "",
      weatherCode: opts.weatherCode,
      scene: opts.scene ?? "",
      preference: opts.preference ?? "",
    },
  });
  if (error) {
    throw new Error("智能推荐暂不可用，请稍后重试，也可手动搭配");
  }
  const res = (data ?? {}) as { ids?: string[]; reason?: string };
  const ids = Array.isArray(res.ids) ? res.ids : [];
  if (ids.length === 0) {
    throw new Error("暂时没有找到合适的搭配，请换个场景重试或手动搭配");
  }
  const byId = new Map(list.map((it) => [it.id, it]));
  const items = ids
    .map((id) => byId.get(id))
    .filter((it): it is ClothingItem => Boolean(it))
    .slice(0, 6);
  if (items.length === 0) {
    throw new Error("推荐中的衣物已发生变化，请重新推荐或手动搭配");
  }
  return { items, reason: res.reason ?? "" };
}
