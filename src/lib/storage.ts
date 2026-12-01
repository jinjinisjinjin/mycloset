import { isCloudSyncEnabled, syncScope } from "@/lib/syncPreference";
import { safeSetItem } from "./storageGuard";
import { sb, TABLES } from "@/lib/supabase";
import { favoriteRecordKey } from "./favoriteIdentity";
import {
  loadWardrobe, saveWardrobe as saveLocalWardrobe, type ClothingItem,
  loadOutfits, saveOutfits as saveLocalOutfits, type OutfitRecord,
  loadFavorites, saveFavorites as saveLocalFavorites, type FavoriteRecord,
  loadProfile, saveProfile as saveLocalProfile, type UserProfile,
} from "@/lib/store";
import {
  cacheImage,
  ensureCacheSpace,
  cacheKeyFromUrl,
  getCachedBlob,
  LOCAL_PREFIX,
} from "@/lib/imageCache";
import { syncInsert, syncLoad, flushWardrobeDeletes, initializeWardrobeSync } from "@/lib/sync";

// ── 图片存储 ──
const BUCKET = "clothing-images";
const CACHE_MAX_WIDTH = 600;

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise
      .then((value) => { clearTimeout(timer); resolve(value); })
      .catch((error) => { clearTimeout(timer); reject(error); });
  });
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return String(error);
}

function assertNoSupabaseError(
  error: { message: string; code?: string } | null,
  context: string,
): void {
  if (error) {
    console.warn("[storage] 云端请求未成功", { code: error.code || "UNKNOWN" });
    throw new Error(context);
  }
}

/** 将 base64 图片等比缩放至 maxWidth，返回 base64。 */
function downsampleBase64(base64DataUrl: string, maxWidth: number): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.width <= maxWidth) {
        resolve(base64DataUrl);
        return;
      }
      const scale = maxWidth / img.width;
      const canvas = document.createElement("canvas");
      canvas.width = maxWidth;
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(base64DataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => resolve(base64DataUrl);
    img.src = base64DataUrl;
  });
}

function base64ToBlob(base64DataUrl: string): Blob | null {
  const match = base64DataUrl.match(/^data:(.*?);base64,(.*)$/);
  if (!match) return null;
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: match[1] });
}

/** 缩略图缓存属于可重建数据；失败必须可观测，但不阻断主数据保存。 */
async function cacheToLocal(base64DataUrl: string, cacheKey: string): Promise<void> {
  const blob = base64ToBlob(base64DataUrl);
  if (!blob) {
    console.warn(`[storage] 无法解析缩略图缓存数据: ${cacheKey}`);
    return;
  }
  try {
    await ensureCacheSpace(blob.size);
    await cacheImage(cacheKey, blob);
  } catch (error: unknown) {
    console.warn(`[storage] 缩略图缓存失败: ${cacheKey}`, error);
  }
}

/** 原始本地图属于主数据：只有 IndexedDB 事务完成后才返回 local:// 引用。 */
async function persistOriginalLocally(
  base64DataUrl: string,
  itemId: string,
  variant: "main" | "transparent",
): Promise<string> {
  const blob = base64ToBlob(base64DataUrl);
  if (!blob) throw new Error("图片不是有效的 base64 数据");
  const key = `local_${itemId}_${variant}`;
  await ensureCacheSpace(blob.size);
  await cacheImage(key, blob);
  return `${LOCAL_PREFIX}${key}`;
}

async function currentSession() {
  if (!isCloudSyncEnabled()) return null;
  try {
    const { data, error } = await sb.auth.getSession();
    if (error) {
      console.warn("[storage] 获取登录状态失败:", error.message);
      return null;
    }
    return data.session;
  } catch (error: unknown) {
    console.warn("[storage] 获取登录状态异常:", errorMessage(error));
    return null;
  }
}

/** 上传头像到 Supabase Storage，失败返回空字符串，不把 base64 塞入资料表。 */
export async function uploadAvatar(base64DataUrl: string, userId: string): Promise<string> {
  if (userId !== syncScope()) return "";
  const startMs = Date.now();
  const sizeKb = base64DataUrl ? (base64DataUrl.length / 1024).toFixed(1) : "0";
  console.log(`[头像上传] 开始上传，大小: ${sizeKb} KB`);

  if (base64DataUrl.startsWith("https://") && base64DataUrl.includes("supabase")) {
    return base64DataUrl;
  }
  const blob = base64ToBlob(base64DataUrl);
  if (!blob) {
    console.warn("[头像上传] 非有效 base64 数据");
    return "";
  }
  if (!await currentSession()) {
    return persistOriginalLocally(base64DataUrl, `avatar_${userId}`, "main");
  }

  try {
    const session = await currentSession();
    const path = `${session!.user.id}/avatars/${crypto.randomUUID()}.jpg`;
    const { error } = await withTimeout(
      sb.storage.from(BUCKET).upload(path, blob, {
        upsert: true,
        contentType: blob.type || "image/jpeg",
      }),
      20000,
      "头像上传超时，请检查网络后重试",
    );
    if (error) {
      console.error("[头像上传] Storage 上传失败:", error.message);
      return "";
    }
    const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
    console.log(`[头像上传] Storage 上传成功，耗时 ${Date.now() - startMs}ms`);
    return data.publicUrl;
  } catch (error: unknown) {
    console.error("[头像上传] Storage 上传异常:", errorMessage(error));
    return "";
  }
}

export async function uploadToStorage(
  base64DataUrl: string,
  itemId: string,
  variant: "main" | "transparent" = "main",
  expectedAccount?: string,
): Promise<string> {
  if (base64DataUrl.startsWith("https://") && base64DataUrl.includes("supabase")) {
    return base64DataUrl;
  }

  const session = await currentSession();
  if (expectedAccount && session?.user.id !== expectedAccount) return base64DataUrl;

  // 已有本地引用：未登录时保持原引用，登录后再尝试迁移到云端。
  if (base64DataUrl.startsWith(LOCAL_PREFIX)) {
    if (!session) return base64DataUrl;
    const key = base64DataUrl.slice(LOCAL_PREFIX.length);
    const blob = await getCachedBlob(key);
    if (!blob) {
      console.error(`[storage] 本地图片引用已失效: ${key}`);
      return base64DataUrl;
    }
    const ext = blob.type.includes("png") ? "png" : "jpg";
      const path = `${session.user.id}/${itemId}/${variant}_${crypto.randomUUID()}.${ext}`;
      try {
        const { error } = await withTimeout(
          sb.storage.from(BUCKET).upload(path, blob, {
            upsert: true,
            contentType: blob.type,
          }),
          20000,
          "本地图迁移云端超时，请检查网络后重试",
        );
        if (error) {
          console.warn("[storage] 本地图迁移云端失败:", error.message);
          return base64DataUrl;
        }
      const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
      void cacheImage(cacheKeyFromUrl(data.publicUrl), blob).catch((error: unknown) => {
        console.warn("[storage] 云端图片本地缓存失败:", error);
      });
      return data.publicUrl;
    } catch (error: unknown) {
      console.warn("[storage] 本地图迁移云端异常:", errorMessage(error));
      return base64DataUrl;
    }
  }

  if (!base64ToBlob(base64DataUrl)) return base64DataUrl;

  if (!session) {
    try {
      const localUrl = await persistOriginalLocally(base64DataUrl, itemId, variant);
      console.log("[storage] 未登录，原图已持久化到 IndexedDB");
      return localUrl;
    } catch (error: unknown) {
      // 保留原始 base64 比返回一个不存在的 local:// 引用更安全。
      console.error("[storage] 原图本地持久化失败，保留 base64:", error);
      return base64DataUrl;
    }
  }

  const blob = base64ToBlob(base64DataUrl);
  if (!blob) return base64DataUrl;
  const ext = blob.type.includes("jpeg") || blob.type.includes("jpg") ? "jpg" : "png";
  const path = `${session.user.id}/${itemId}/${variant}_${crypto.randomUUID()}.${ext}`;
  try {
    const { error } = await withTimeout(
      sb.storage.from(BUCKET).upload(path, blob, {
        upsert: true,
        contentType: blob.type,
      }),
      20000,
      "图片上传超时，请检查网络后重试",
    );
    if (error) throw new Error(error.message);

    const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
    const cacheKey = cacheKeyFromUrl(data.publicUrl);
    void downsampleBase64(base64DataUrl, CACHE_MAX_WIDTH)
      .then((downsampled) => cacheToLocal(downsampled, cacheKey))
      .catch((error: unknown) => {
        console.warn("[storage] 生成本地缩略图失败:", error);
      });
    return data.publicUrl;
  } catch (error: unknown) {
    console.warn("[storage] 图片上传未完成，先保存到本机:", errorMessage(error));
    try {
      return await persistOriginalLocally(base64DataUrl, itemId, variant);
    } catch (localError) {
      console.warn("[storage] 图片本机保存失败", localError);
      return base64DataUrl;
    }
  }
}

// ── 判断登录状态 ──
let authCheck: (() => boolean) | null = null;
export function setAuthChecker(fn: () => boolean): void { authCheck = fn; }
export function isLoggedIn(): boolean { return authCheck?.() ?? false; }

async function uid(): Promise<string | null> {
  return (await currentSession())?.user?.id ?? null;
}

const recordQueues = new Map<string, Promise<void>>();

function recordSyncKey(kind: string, scope = syncScope()): string {
  return `sk_pending_${kind}_${scope}`;
}

function initializeRecordSync(kind: "outfits" | "favorites"): void {
  if (!isCloudSyncEnabled()) return;
  const scope = syncScope();
  const initialized = `sk_records_sync_initialized_${kind}_${scope}`;
  if (localStorage.getItem(initialized) === "true") return;
  const records = kind === "outfits" ? loadOutfits() : loadFavorites();
  const key = recordSyncKey(kind, scope);
  if (records.length && localStorage.getItem(key) === null) {
    const version = crypto.randomUUID();
    if (!safeSetItem(key, JSON.stringify({ version, deleted: [] }))) throw new Error("本机历史记录尚未完成同步准备，已保留原数据");
    safeSetItem(`sk_records_revision_${kind}_${scope}`, version);
  }
  if (!safeSetItem(initialized, "true")) throw new Error("同步状态尚未保存，已保留本机历史记录");
}

export function hasPendingRecords(kind: string): boolean {
  return localStorage.getItem(recordSyncKey(kind)) !== null;
}

async function saveRecords(
  kind: "outfits" | "favorites",
  records: OutfitRecord[] | FavoriteRecord[],
  previous: OutfitRecord[] | FavoriteRecord[],
  localSaved: boolean,
): Promise<void> {
  const scope = syncScope();
  const key = recordSyncKey(kind, scope);
  const oldPending = JSON.parse(localStorage.getItem(key) || '{"deleted":[]}') as { deleted: string[] };
  const identity = (record: OutfitRecord | FavoriteRecord) => kind === "favorites"
    ? favoriteRecordKey(record as FavoriteRecord) : record.date;
  const retained = new Set(records.map(identity));
  const deleted = [...new Set([...oldPending.deleted, ...previous.map(identity)])]
    .filter((key) => !retained.has(key));
  const version = crypto.randomUUID();
  const pending = JSON.stringify({ version, deleted });
  safeSetItem(`sk_records_revision_${kind}_${scope}`, version);
  const pendingSaved = safeSetItem(key, pending);
  if (!isCloudSyncEnabled(scope)) {
    if (!localSaved || !pendingSaved) throw new Error("本机数据未能完整保存，请检查存储空间");
    return;
  }
  const session = await currentSession();
  if (!session) {
    if (!localSaved) throw new Error("本机数据未能保存，请检查存储空间");
    return;
  }
  const run = async () => {
    const { error } = await sb.rpc("save_account_records", {
      record_kind: kind, records, deleted_dates: deleted, expected_account_id: session.user.id,
    });
    assertNoSupabaseError(error, localSaved ? "云端同步失败，本机记录已保留" : "本机和云端均未保存，请检查网络和存储空间");
    if (localStorage.getItem(key) === pending) localStorage.removeItem(key);
  };
  const previousTask = recordQueues.get(key) || Promise.resolve();
  const task = previousTask.catch(() => {}).then(run);
  recordQueues.set(key, task);
  try {
    await task;
  } finally {
    if (recordQueues.get(key) === task) recordQueues.delete(key);
  }
}

// ═══════════ Wardrobe ═══════════
export async function saveWardrobe(items: ClothingItem[]): Promise<void> {
  const localSaved = saveLocalWardrobe(items);
  const userId = await uid();
  if (!userId) {
    if (!localSaved) throw new Error("衣橱未能保存到当前设备");
    return;
  }

  let failed = 0;
  for (const item of items) {
    if (!await syncInsert(item)) failed += 1;
  }
  if (failed > 0) {
    throw new Error(`${failed} 件衣物未能同步到云端${localSaved ? "，本地副本已保留" : ""}`);
  }
}

export async function getWardrobe(): Promise<ClothingItem[]> {
  const cloud = await syncLoad();
  if (cloud) saveLocalWardrobe(cloud);
  return cloud ?? loadWardrobe();
}

// ═══════════ Outfits ═══════════
export async function saveOutfits(records: OutfitRecord[]): Promise<void> {
  const previous = loadOutfits();
  const saved = saveLocalOutfits(records);
  await saveRecords("outfits", records, previous, saved);
}

export async function getOutfits(): Promise<OutfitRecord[]> {
  initializeRecordSync("outfits");
  if (hasPendingRecords("outfits")) return loadOutfits();
  const scope = syncScope();
  const revision = localStorage.getItem(`sk_records_revision_outfits_${scope}`);
  const userId = await uid();
  if (!userId) return loadOutfits();
  try {
    const { data, error } = await sb.from(TABLES.OUTFITS)
      .select("*")
      .eq("user_id", userId)
      .order("date", { ascending: false });
    assertNoSupabaseError(error, "读取云端穿搭记录失败");
    if (scope !== syncScope() || revision !== localStorage.getItem(`sk_records_revision_outfits_${scope}`)) return loadOutfits();
    const records = (data || []).map(({ user_id, avatar_url, ...record }) => ({
      ...record, avatarUrl: avatar_url,
    })) as OutfitRecord[];
    saveLocalOutfits(records);
    return records;
  } catch (error: unknown) {
    console.warn("[storage] 云端穿搭读取失败，使用本地副本:", error);
    return loadOutfits();
  }
}

// ═══════════ Favorites ═══════════
export async function saveFavorites(records: FavoriteRecord[]): Promise<void> {
  const previous = loadFavorites();
  const saved = saveLocalFavorites(records);
  await saveRecords("favorites", records, previous, saved);
}

export async function getFavorites(): Promise<FavoriteRecord[]> {
  initializeRecordSync("favorites");
  if (hasPendingRecords("favorites")) return loadFavorites();
  const scope = syncScope();
  const revision = localStorage.getItem(`sk_records_revision_favorites_${scope}`);
  const userId = await uid();
  if (!userId) return loadFavorites();
  try {
    const { data, error } = await sb.from(TABLES.FAVORITES)
      .select("*")
      .eq("user_id", userId)
      .order("favoritedAt", { ascending: false });
    assertNoSupabaseError(error, "读取云端收藏记录失败");
    if (scope !== syncScope() || revision !== localStorage.getItem(`sk_records_revision_favorites_${scope}`)) return loadFavorites();
    const records = (data || []).map(({ user_id, ...record }) => record) as FavoriteRecord[];
    saveLocalFavorites(records);
    return records;
  } catch (error: unknown) {
    console.warn("[storage] 云端收藏读取失败，使用本地副本:", error);
    return loadFavorites();
  }
}

// ═══════════ Profile ═══════════
export async function saveUserProfile(profile: UserProfile): Promise<void> {
  const localSaved = saveLocalProfile(profile);
  const userId = await uid();
  if (!userId) {
    if (!localSaved) throw new Error("个人资料未能保存到当前设备");
    return;
  }
  const { saveProfileToCloud } = await import("./profileSync");
  if (!await saveProfileToCloud(profile)) {
    throw new Error("个人资料云端保存失败，本地副本已保留");
  }
}

export async function getUserProfile(): Promise<UserProfile> {
  const userId = await uid();
  if (!userId) return loadProfile();
  const { fetchProfileFromCloud } = await import("./profileSync");
  return await fetchProfileFromCloud(loadProfile().id) || loadProfile();
}

// ═══════════ 迁移：本地 → 云端 ═══════════
export async function syncLocalToCloud(pendingOnly = false): Promise<{ success: number; failed: number }> {
  let success = 0;
  let failed = 0;
  if (!await uid()) return { success, failed };
  initializeWardrobeSync();
  initializeRecordSync("outfits");
  initializeRecordSync("favorites");
  await flushWardrobeDeletes();

  const localOutfits = loadOutfits();
  if (hasPendingRecords("outfits") || (!pendingOnly && localOutfits.length > 0)) {
    try {
      await saveOutfits(localOutfits);
      success += localOutfits.length;
    } catch (error: unknown) {
      console.warn("[storage] 本地穿搭同步失败:", error);
      failed += localOutfits.length;
    }
  }

  const localFavorites = loadFavorites();
  if (hasPendingRecords("favorites") || (!pendingOnly && localFavorites.length > 0)) {
    try {
      await saveFavorites(localFavorites);
      success += localFavorites.length;
    } catch (error: unknown) {
      console.warn("[storage] 本地收藏同步失败:", error);
      failed += localFavorites.length;
    }
  }

  const pendingItems = new Set<string>(JSON.parse(localStorage.getItem(`sk_pending_wardrobe_${syncScope()}`) || "[]"));
  for (const item of loadWardrobe()) {
    if (pendingOnly && !pendingItems.has(item.id)) continue;
    if (await syncInsert(item)) success += 1;
    else failed += 1;
  }

  return { success, failed };
}

export async function restoreCloudToLocal(): Promise<number> {
  if (!await uid()) throw new Error("请先登录并开启云端同步");
  const outfits = await getOutfits();
  const favorites = await getFavorites();
  const wardrobe = await syncLoad();
  if (wardrobe) saveLocalWardrobe(wardrobe);
  return outfits.length + favorites.length + (wardrobe?.length || 0);
}
