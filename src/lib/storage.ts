import { sb, TABLES } from "@/lib/supabase";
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
import { syncInsert, syncLoad } from "@/lib/sync";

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
  error: { message: string } | null,
  context: string,
): void {
  if (error) throw new Error(`${context}: ${error.message}`);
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
  const startMs = Date.now();
  const sizeKb = base64DataUrl ? (base64DataUrl.length / 1024).toFixed(1) : "0";
  console.log(`[头像上传] 开始上传，userId: ${userId}，大小: ${sizeKb} KB`);

  if (base64DataUrl.startsWith("https://") && base64DataUrl.includes("supabase")) {
    return base64DataUrl;
  }
  const blob = base64ToBlob(base64DataUrl);
  if (!blob) {
    console.warn("[头像上传] 非有效 base64 数据");
    return "";
  }
  if (!await currentSession()) {
    console.warn("[头像上传] 未登录，无法上传到 Storage");
    return "";
  }

  try {
    const path = `avatars/${userId}.jpg`;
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
): Promise<string> {
  if (base64DataUrl.startsWith("https://") && base64DataUrl.includes("supabase")) {
    return base64DataUrl;
  }

  const session = await currentSession();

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
      const path = `${itemId}/${variant}.${ext}`;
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
  const path = `${itemId}/${variant}.${ext}`;
  try {
    const { error } = await withTimeout(
      sb.storage.from(BUCKET).upload(path, blob, {
        upsert: true,
        contentType: blob.type,
      }),
      20000,
      "图片上传超时，请检查网络后重试",
    );
    if (error) {
      console.warn("[storage] 图片上传失败，保留原始数据:", error.message);
      return base64DataUrl;
    }

    const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
    const cacheKey = cacheKeyFromUrl(data.publicUrl);
    void downsampleBase64(base64DataUrl, CACHE_MAX_WIDTH)
      .then((downsampled) => cacheToLocal(downsampled, cacheKey))
      .catch((error: unknown) => {
        console.warn("[storage] 生成本地缩略图失败:", error);
      });
    return data.publicUrl;
  } catch (error: unknown) {
    console.warn("[storage] 图片上传异常，保留原始数据:", errorMessage(error));
    return base64DataUrl;
  }
}

// ── 判断登录状态 ──
let authCheck: (() => boolean) | null = null;
export function setAuthChecker(fn: () => boolean): void { authCheck = fn; }
export function isLoggedIn(): boolean { return authCheck?.() ?? false; }

async function uid(): Promise<string | null> {
  return (await currentSession())?.user?.id ?? null;
}

type CloudRow = Record<string, unknown>;

/**
 * Supabase 的查询错误不会自动 throw。替换整组记录时先备份云端旧值；
 * 新写入失败会尽力回滚，且本地副本始终先保存，避免“删成功、插入失败”后无处恢复。
 */
async function replaceCloudRowsWithRollback(
  table: string,
  userId: string,
  rows: CloudRow[],
  batchSize: number,
): Promise<void> {
  const previousResult = await sb.from(table).select("*").eq("user_id", userId);
  assertNoSupabaseError(previousResult.error, `${table} 云端备份失败`);
  const previousRows = (previousResult.data ?? []) as CloudRow[];

  const deleteResult = await sb.from(table).delete().eq("user_id", userId);
  assertNoSupabaseError(deleteResult.error, `${table} 删除旧记录失败`);

  try {
    for (let i = 0; i < rows.length; i += batchSize) {
      const insertResult = await sb.from(table).insert(rows.slice(i, i + batchSize));
      assertNoSupabaseError(insertResult.error, `${table} 写入新记录失败`);
    }
  } catch (error: unknown) {
    console.error(`[storage] ${table} 覆盖写入失败，开始回滚`, error);
    const clearPartial = await sb.from(table).delete().eq("user_id", userId);
    if (clearPartial.error) {
      console.error(`[storage] ${table} 回滚前清理失败:`, clearPartial.error.message);
    } else {
      for (let i = 0; i < previousRows.length; i += batchSize) {
        const restoreResult = await sb.from(table).insert(previousRows.slice(i, i + batchSize));
        if (restoreResult.error) {
          console.error(`[storage] ${table} 回滚失败:`, restoreResult.error.message);
          break;
        }
      }
    }
    throw error;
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
  return cloud && cloud.length > 0 ? cloud : loadWardrobe();
}

// ═══════════ Outfits ═══════════
export async function saveOutfits(records: OutfitRecord[]): Promise<void> {
  const localSaved = saveLocalOutfits(records);
  const userId = await uid();
  if (!userId) {
    if (!localSaved) throw new Error("穿搭记录未能保存到当前设备");
    return;
  }

  try {
    const rows = records.map((record) => ({ ...record, user_id: userId }));
    await replaceCloudRowsWithRollback(TABLES.OUTFITS, userId, rows, 50);
  } catch (error: unknown) {
    if (!localSaved) throw new Error(`穿搭记录本地与云端均保存失败: ${errorMessage(error)}`);
    throw error;
  }
}

export async function getOutfits(): Promise<OutfitRecord[]> {
  const userId = await uid();
  if (!userId) return loadOutfits();
  try {
    const { data, error } = await sb.from(TABLES.OUTFITS)
      .select("*")
      .eq("user_id", userId)
      .order("date", { ascending: false });
    assertNoSupabaseError(error, "读取云端穿搭记录失败");
    return data && data.length > 0 ? data as OutfitRecord[] : loadOutfits();
  } catch (error: unknown) {
    console.warn("[storage] 云端穿搭读取失败，使用本地副本:", error);
    return loadOutfits();
  }
}

// ═══════════ Favorites ═══════════
export async function saveFavorites(records: FavoriteRecord[]): Promise<void> {
  const localSaved = saveLocalFavorites(records);
  const userId = await uid();
  if (!userId) {
    if (!localSaved) throw new Error("收藏记录未能保存到当前设备");
    return;
  }

  try {
    const rows = records.map((record) => ({ ...record, user_id: userId }));
    await replaceCloudRowsWithRollback(TABLES.FAVORITES, userId, rows, 100);
  } catch (error: unknown) {
    if (!localSaved) throw new Error(`收藏记录本地与云端均保存失败: ${errorMessage(error)}`);
    throw error;
  }
}

export async function getFavorites(): Promise<FavoriteRecord[]> {
  const userId = await uid();
  if (!userId) return loadFavorites();
  try {
    const { data, error } = await sb.from(TABLES.FAVORITES)
      .select("*")
      .eq("user_id", userId)
      .order("date", { ascending: false });
    assertNoSupabaseError(error, "读取云端收藏记录失败");
    return data && data.length > 0 ? data as FavoriteRecord[] : loadFavorites();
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
  const { error } = await sb.from(TABLES.PROFILES)
    .upsert({ ...profile, user_id: userId }, { onConflict: "user_id" });
  if (error) {
    if (!localSaved) throw new Error(`个人资料本地与云端均保存失败: ${error.message}`);
    throw new Error(`个人资料云端保存失败，本地副本已保留: ${error.message}`);
  }
}

export async function getUserProfile(): Promise<UserProfile> {
  const userId = await uid();
  if (!userId) return loadProfile();
  try {
    const { data, error } = await sb.from(TABLES.PROFILES)
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    assertNoSupabaseError(error, "读取云端个人资料失败");
    return data ? data as UserProfile : loadProfile();
  } catch (error: unknown) {
    console.warn("[storage] 云端个人资料读取失败，使用本地副本:", error);
    return loadProfile();
  }
}

// ═══════════ 迁移：本地 → 云端 ═══════════
export async function syncLocalToCloud(): Promise<{ success: number; failed: number }> {
  let success = 0;
  let failed = 0;
  if (!await uid()) return { success, failed };

  const localOutfits = loadOutfits();
  if (localOutfits.length > 0) {
    try {
      await saveOutfits(localOutfits);
      success += localOutfits.length;
    } catch (error: unknown) {
      console.warn("[storage] 本地穿搭同步失败:", error);
      failed += localOutfits.length;
    }
  }

  const localFavorites = loadFavorites();
  if (localFavorites.length > 0) {
    try {
      await saveFavorites(localFavorites);
      success += localFavorites.length;
    } catch (error: unknown) {
      console.warn("[storage] 本地收藏同步失败:", error);
      failed += localFavorites.length;
    }
  }

  for (const item of loadWardrobe()) {
    if (await syncInsert(item)) success += 1;
    else failed += 1;
  }

  return { success, failed };
}

export async function restoreCloudToLocal(): Promise<number> {
  const userId = await uid();
  if (!userId) return 0;
  let restored = 0;

  try {
    const { data, error } = await sb.from(TABLES.OUTFITS).select("*").eq("user_id", userId);
    assertNoSupabaseError(error, "恢复穿搭记录失败");
    if (data && data.length > 0 && saveLocalOutfits(data as OutfitRecord[])) restored += data.length;
  } catch (error: unknown) {
    console.warn("[storage] 恢复穿搭记录失败:", error);
  }

  try {
    const { data, error } = await sb.from(TABLES.FAVORITES).select("*").eq("user_id", userId);
    assertNoSupabaseError(error, "恢复收藏记录失败");
    if (data && data.length > 0 && saveLocalFavorites(data as FavoriteRecord[])) restored += data.length;
  } catch (error: unknown) {
    console.warn("[storage] 恢复收藏记录失败:", error);
  }

  const wardrobe = await syncLoad();
  if (wardrobe && wardrobe.length > 0) {
    if (saveLocalWardrobe(wardrobe)) restored += wardrobe.length;
    else console.error("[storage] 云端衣橱已读取，但本地写入失败");
  }

  return restored;
}
