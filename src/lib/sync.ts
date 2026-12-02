import { accountSession } from "./accountSession";
import { assertStorageHealthy, readStored, stringList } from "./storageIntegrity";
/**
 * Wardrobe localStorage ↔ Supabase sync bridge.
 * Only syncs when user is logged in — user_id scoped.
 *
 * 双表收敛：衣橱主表 = clothing_items（含结构化列 + data JSONB）。
 * - 结构化列供 recommend-outfit Edge Function 做 SQL 筛选
 * - data JSONB 存完整 ClothingItem 对象，供登录后从云端还原
 * - wardrobe 表不再用于衣橱读写；手动同步与恢复也统一走 clothing_items
 */

import { isCloudSyncEnabled, syncScope } from "@/lib/syncPreference";
import { sb } from "@/lib/supabase";
import type { ClothingItem } from "@/lib/store";
import { saveWardrobe, loadWardrobe } from "@/lib/store";
import { safeSetItem } from "@/lib/storageGuard";

async function currentUserId(): Promise<string | null> {
  loadWardrobe(); getTombs(); readStored<string[]>(pendingKey(), stringList, []); assertStorageHealthy();
  if (!isCloudSyncEnabled()) return null;
  try {
    return (await accountSession())?.user.id ?? null;
  } catch { return null; }
}

const getTombKey = (scope = syncScope()) => `sk_deleted_ids_${scope}`;

function getTombs(scope = syncScope()): Set<string> {
  return new Set(readStored<string[]>(getTombKey(scope), stringList, []));
}
function addTomb(id: string, scope: string) {
  const t = getTombs(scope); t.add(id);
  if (!safeSetItem(getTombKey(scope), JSON.stringify([...t]))) throw new Error("删除记录未能保存，请重试");
}
function removeTomb(id: string, scope: string) { const t = getTombs(scope); t.delete(id); safeSetItem(getTombKey(scope), JSON.stringify([...t])); }

// Serialize writes to the same item so an older upload cannot finish after its edit/delete.
const itemWrites = new Map<string, Promise<unknown>>();
async function writeItem<T>(scope: string, id: string, operation: () => Promise<T>): Promise<T> {
  const key = `${scope}/${id}`;
  const previous = itemWrites.get(key) || Promise.resolve();
  const task = previous.catch(() => {}).then(operation);
  itemWrites.set(key, task);
  try { return await task; }
  finally { if (itemWrites.get(key) === task) itemWrites.delete(key); }
}

const LEGACY_TO_DB_CATEGORY: Record<string, string> = {
  "上衣":"上衣","外套":"外套","裤子":"下装","裙子":"下装",
  "鞋子":"鞋","包":"配饰","包包":"配饰","西装":"外套","帽子":"配饰","腰带":"配饰",
  "围巾":"配饰","丝巾":"配饰","手套":"配饰","项链":"配饰",
  "耳环":"配饰","发饰":"配饰",
};

function guessSub(item: ClothingItem): string { return item.subCategory || "T恤"; }
function guessColor(item: ClothingItem): string { return item.color || item.tags[0] || "黑色"; }
function guessMat(item: ClothingItem): string { return item.material || item.tags[1] || "棉"; }
function guessStyle(item: ClothingItem): string { return item.tags[2] || "休闲"; }
function guessSeason(item: ClothingItem): string {
  const avg = (item.tempRange[0] + item.tempRange[1]) / 2;
  return avg >= 25 ? "春夏" : avg <= 10 ? "秋冬" : "四季皆宜";
}

function pendingKey(scope = syncScope()): string {
  return `sk_pending_wardrobe_${scope}`;
}

/** Preserve pre-sync local wardrobes on the first launch of the new sync protocol. */
export function initializeWardrobeSync(): void {
  if (!isCloudSyncEnabled()) return;
  const scope = syncScope();
  const initialized = `sk_wardrobe_sync_initialized_${scope}`;
  if (localStorage.getItem(initialized) === "true") return;
  const pending = new Set<string>(readStored<string[]>(pendingKey(scope), stringList, []));
  const tombs = getTombs(scope);
  for (const item of loadWardrobe()) {
    if (!tombs.has(item.id)) pending.add(item.id);
  }
  if (pending.size && !safeSetItem(pendingKey(scope), JSON.stringify([...pending]))) {
    throw new Error("旧版本机衣橱尚未能完成同步准备，已保留原数据");
  }
  if (!safeSetItem(initialized, "true")) throw new Error("同步状态尚未保存，已保留本机衣橱");
}

async function cloudItemId(id: string, userId: string): Promise<string> {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return id;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${userId}/${id}`));
  const hex = Array.from(new Uint8Array(digest)).slice(0, 16).map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export async function syncInsert(item: ClothingItem): Promise<string | null> {
  const scope = syncScope();
  const key = pendingKey(scope);
  const pending = new Set<string>(readStored<string[]>(key, stringList, []));
  pending.add(item.id);
  safeSetItem(`sk_wardrobe_revision_${scope}`, crypto.randomUUID());
  safeSetItem(key, JSON.stringify([...pending]));
  return writeItem(scope, item.id, async () => {
  const userId = await currentUserId();
  if (!userId || scope !== syncScope() || getTombs(scope).has(item.id)) return null;
  try {
    const { uploadToStorage } = await import("./storage");
    if (scope !== syncScope()) return null;
    const imageUrl = await uploadToStorage(item.imageUrl || "", item.id, "main", userId);
    const transparentUrl = item.transparentUrl
      ? await uploadToStorage(item.transparentUrl, item.id, "transparent", userId)
      : undefined;
    if (scope !== syncScope() || getTombs(scope).has(item.id)) return null;
    if ([imageUrl, transparentUrl].some((url) => url?.startsWith("local://") || url?.startsWith("data:"))) {
      throw new Error("图片尚未上传，衣物已保留在本机");
    }
    const syncedItem = { ...item, imageUrl, transparentUrl };
    const body = {
      id: await cloudItemId(item.id, userId), local_id: item.id, user_id: userId,
      category: LEGACY_TO_DB_CATEGORY[item.category] || "配饰",
      sub_category: guessSub(item), color: guessColor(item),
      material: guessMat(item), style: guessStyle(item),
      season: guessSeason(item), image_url: imageUrl,
      name: item.name || null, price: item.price || null, data: syncedItem,
    };
    const { error } = await sb.from("clothing_items").upsert(body, { onConflict: "id" });
    if (error) throw error;
    if (scope === syncScope()) {
      safeSetItem(`sk_wardrobe_revision_${scope}`, crypto.randomUUID());
      const current = loadWardrobe();
      const latest = current.find((entry) => entry.id === item.id);
      if (latest && JSON.stringify(latest) === JSON.stringify(item)) {
        if(!saveWardrobe(current.map((entry) => entry.id === item.id ? syncedItem : entry)))return item.id;
        const remaining = (readStored<string[]>(key, stringList, []))
          .filter((id) => id !== item.id);
        if (remaining.length) safeSetItem(key, JSON.stringify(remaining));
        else localStorage.removeItem(key);
      }
    }
    return item.id;
  } catch (error) {
    console.warn("[sync] 衣物保留在本机，等待重试", error);
    return null;
  }
  });
}

export async function syncUpdate(item: ClothingItem): Promise<void> {
  await syncInsert(item);
}

export async function syncDelete(id: string): Promise<void> {
  const scope = syncScope();
  addTomb(id, scope);
  safeSetItem(`sk_wardrobe_revision_${scope}`, crypto.randomUUID());
  const key = pendingKey(scope);
  const remaining = (readStored<string[]>(key, stringList, [])).filter((value) => value !== id);
  if (remaining.length) safeSetItem(key, JSON.stringify(remaining));
  else localStorage.removeItem(key);
  await writeItem(scope, id, async () => {
    const userId = await currentUserId();
    if (!userId || scope !== syncScope()) return;
    try {
      const { error } = await sb.from("clothing_items").delete().eq("id", await cloudItemId(id, userId)).eq("user_id", userId);
      if (error) console.warn("[sync] delete:", error.message);
      else removeTomb(id, scope);
    } catch (e) { console.warn("[sync] delete err:", e); }
  });
}

/**
 * 从云端 clothing_items 表加载当前用户的完整衣橱。
 * 用 data JSONB 列还原完整 ClothingItem；data 为 null（旧数据）时用结构化列兜底。
 *
 * 返回值约定：
 * - null  = 未登录或出错 → 调用方不应覆盖本地
 * - 返回云端记录与本机待同步修改合并后的快照；旧版本机数据先登记待同步。
 * - 已建立同步基线且没有待同步修改时，允许空云列表反映其他设备的删除。
 */
export async function syncLoad(): Promise<ClothingItem[] | null> {
  const userId = await currentUserId();
  if (!userId) return null;
  try {
    const scope = syncScope();
    initializeWardrobeSync();
    const revision = localStorage.getItem(`sk_wardrobe_revision_${scope}`);
    const rows: ClothingItemRow[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await sb.from("clothing_items")
        .select("*").eq("user_id", userId).order("id").range(offset, offset + 499);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < 500) break;
    }
    if (scope !== syncScope()) return null;
    if (revision !== localStorage.getItem(`sk_wardrobe_revision_${scope}`)) return loadWardrobe();
    const cloud = rows.map(rowToClothingItem);
    const dirty = new Set<string>(readStored<string[]>(pendingKey(), stringList, []));
    const merged = new Map(cloud.map((item) => [item.id, item]));
    for (const item of loadWardrobe()) {
      if (dirty.has(item.id)) merged.set(item.id, item);
    }
    const tombs = getTombs();
    return [...merged.values()].filter((item) => !tombs.has(item.id));
  } catch (e) { console.warn("[sync] load err:", e); return null; }
}

interface ClothingItemRow {
  id?: unknown;
  local_id?: unknown;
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
    const data = row.data as Partial<ClothingItem>;
    return { ...data, id: String(data.id || row.local_id || row.id || "") } as ClothingItem;
  }
  // 防御性兜底：data 为 null（旧数据 / 未迁移）时用结构化列拼不完整对象
  const color = optionalString(row.color);
  const material = optionalString(row.material);
  const style = optionalString(row.style);
  return {
    id: String(row.local_id || row.id || ""),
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


export async function flushWardrobeDeletes(): Promise<void> {
  for (const id of getTombs()) await syncDelete(id);
}
