/**
 * Wardrobe localStorage ↔ Supabase sync bridge.
 * Only syncs when user is logged in — user_id scoped.
 */

import { sb } from "@/lib/supabase";
import type { ClothingItem } from "@/lib/store";
import { saveWardrobe, loadWardrobe, loadSettings } from "@/lib/store";

async function currentUserId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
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
  };
  try {
    const { error } = await sb.from("clothing_items").insert(body);
    if (error) { console.warn("[sync] insert:", error.message); return null; }
    return item.id;
  } catch (e) { console.warn("[sync] insert err:", e); return null; }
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
