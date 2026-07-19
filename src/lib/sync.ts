/**
 * Wardrobe localStorage ↔ Supabase sync bridge.
 * Only syncs when user is logged in — user_id scoped.
 *
 * 双表收敛：衣橱主表 = clothing_items（含结构化列 + data JSONB）。
 * - 结构化列供 recommend-outfit Edge Function 做 SQL 筛选
 * - data JSONB 存完整 ClothingItem 对象，供登录后从云端还原
 * - wardrobe 表不再用于衣橱读写；手动同步与恢复也统一走 clothing_items
 */

import { sb } from "@/lib/supabase";
import type { ClothingItem } from "@/lib/store";
import { saveWardrobe, loadWardrobe, loadSettings } from "@/lib/store";
import { safeSetItem } from "@/lib/storageGuard";

async function currentUserId(): Promise<string | null> {
  try {
    const { data } = await sb.auth.getSession();
    return data.session?.user?.id ?? null;
  } catch { return null; }
}

const getTombKey = () => {
  try { const s = loadSettings(); return `sk_deleted_ids_${s.activeProfileId || "default"}`; }
  catch { return "sk_deleted_ids_default"; }
};

function getTombs(): Set<string> {
  try { const raw = localStorage.getItem(getTombKey()); return new Set(raw ? JSON.parse(raw) : []); }
  catch { return new Set(); }
}
function addTomb(id: string) { const t = getTombs(); t.add(id); safeSetItem(getTombKey(), JSON.stringify([...t])); }
function removeTomb(id: string) { const t = getTombs(); t.delete(id); safeSetItem(getTombKey(), JSON.stringify([...t])); }

const LEGACY_TO_DB_CATEGORY: Record<string, string> = {
  "上衣":"上衣","外套":"外套","裤子":"下装","裙子":"下装",
  "鞋子":"鞋","包包":"配饰","帽子":"配饰","腰带":"配饰",
  "围巾":"配饰","丝巾":"配饰","手套":"配饰","项链":"配饰",
  "耳环":"配饰","发饰":"配饰",
};

function guessSub(item: ClothingItem): string { return item.subCategory || "T恤"; }
function guessColor(item: ClothingItem): string { return item.tags[0] || "黑色"; }
function guessMat(item: ClothingItem): string { return item.tags[1] || "棉"; }
function guessStyle(item: ClothingItem): string { return item.tags[2] || "休闲"; }
function guessSeason(item: ClothingItem): string {
  const avg = (item.tempRange[0] + item.tempRange[1]) / 2;
  return avg >= 25 ? "春夏" : avg <= 10 ? "秋冬" : "四季皆宜";
}

export async function syncInsert(item: ClothingItem): Promise<string | null> {
  const userId = await currentUserId();
  if (!userId) return null;
  const body = {
    id: item.id, user_id: userId,
    category: LEGACY_TO_DB_CATEGORY[item.category] || "配饰",
    sub_category: guessSub(item), color: guessColor(item),
    material: guessMat(item), style: guessStyle(item),
    season: guessSeason(item), image_url: item.imageUrl || "",
    name: item.name || null, price: item.price || null,
    data: item,
  };
  try {
    const { error } = await sb.from("clothing_items").upsert(body, { onConflict: "id" });
    if (error) { console.warn("[sync] upsert:", error.message); return null; }
    return item.id;
  } catch (e) { console.warn("[sync] upsert err:", e); return null; }
}

export async function syncUpdate(item: ClothingItem): Promise<void> {
  const userId = await currentUserId();
  if (!userId) return;
  const body = {
    category: LEGACY_TO_DB_CATEGORY[item.category] || "配饰",
    sub_category: guessSub(item), color: guessColor(item),
    material: guessMat(item), style: guessStyle(item),
    season: guessSeason(item), image_url: item.imageUrl || "",
    name: item.name || null, price: item.price || null,
    data: item,
  };
  try {
    const { error } = await sb.from("clothing_items").update(body).eq("id", item.id).eq("user_id", userId);
    if (error) console.warn("[sync] update:", error.message);
  } catch (e) { console.warn("[sync] update err:", e); }
}

export async function syncDelete(id: string): Promise<void> {
  const userId = await currentUserId();
  if (!userId) return;
  addTomb(id);
  try {
    const { error } = await sb.from("clothing_items").delete().eq("id", id).eq("user_id", userId);
    if (error) console.warn("[sync] delete:", error.message);
    else removeTomb(id);
  } catch (e) { console.warn("[sync] delete err:", e); }
}

/**
 * 从云端 clothing_items 表加载当前用户的完整衣橱。
 * 用 data JSONB 列还原完整 ClothingItem；data 为 null（旧数据）时用结构化列兜底。
 *
 * 返回值约定：
 * - null  = 未登录或出错 → 调用方不应覆盖本地
 * - 空数组 = 登录但云端为空 → 也不覆盖本地（本地可能有未上传的数据）
 * - 非空数组 = 登录且有云端数据 → 覆盖本地
 */
export async function syncLoad(): Promise<ClothingItem[] | null> {
  const userId = await currentUserId();
  if (!userId) return null;
  try {
    const { data, error } = await sb.from("clothing_items")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) { console.warn("[sync] load:", error.message); return null; }
    if (!data) return null;
    return data.map(rowToClothingItem);
  } catch (e) { console.warn("[sync] load err:", e); return null; }
}

interface ClothingItemRow {
  id?: unknown;
  data?: unknown;
  category?: unknown;
  image_url?: unknown;
  name?: unknown;
  price?: unknown;
  created_at?: unknown;
  sub_category?: unknown;
  color?: unknown;
  material?: unknown;
  style?: unknown;
  season?: unknown;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** 将 clothing_items 行还原为完整 ClothingItem */
function rowToClothingItem(row: ClothingItemRow): ClothingItem {
  // 优先用 data 列还原完整对象
  if (row.data && typeof row.data === "object") {
    return { ...row.data, id: String(row.id ?? "") } as ClothingItem;
  }
  // 防御性兜底：data 为 null（旧数据 / 未迁移）时用结构化列拼不完整对象
  const color = optionalString(row.color);
  const material = optionalString(row.material);
  const style = optionalString(row.style);
  return {
    id: String(row.id ?? ""),
    category: optionalString(row.category) ?? "其他",
    imageUrl: optionalString(row.image_url) ?? "",
    name: optionalString(row.name),
    price: Number(row.price) || 0,
    tags: [color, material, style].filter((value): value is string => Boolean(value)),
    tempRange: [10, 25],
    addedAt: optionalString(row.created_at) ?? new Date().toISOString(),
    subCategory: optionalString(row.sub_category),
    color,
    material,
    season: optionalString(row.season),
  };
}
