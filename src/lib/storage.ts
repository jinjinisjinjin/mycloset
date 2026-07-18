import { sb, TABLES } from "@/lib/supabase";
import {
  loadWardrobe, saveWardrobe as saveLocalWardrobe, ClothingItem,
  loadOutfits, saveOutfits as saveLocalOutfits, OutfitRecord,
  loadFavorites, saveFavorites as saveLocalFavorites, FavoriteRecord,
  loadProfile, saveProfile as saveLocalProfile, UserProfile,
} from "@/lib/store";
import { cacheImage, ensureCacheSpace, cacheKeyFromUrl, getCachedBlob, LOCAL_PREFIX } from "@/lib/imageCache";

// ── 图片存储 ──
const BUCKET = "clothing-images";
const CACHE_MAX_WIDTH = 600;

/** 将 base64 图片等比缩放至 maxWidth，返回 base64 */
function downsampleBase64(base64DataUrl: string, maxWidth: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (img.width <= maxWidth) { resolve(base64DataUrl); return; }
      const scale = maxWidth / img.width;
      const canvas = document.createElement("canvas");
      canvas.width = maxWidth;
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) { resolve(base64DataUrl); return; }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => resolve(base64DataUrl);
    img.src = base64DataUrl;
  });
}

/** 将 base64 转为 Blob 写入 IndexedDB 缓存 */
async function cacheToLocal(base64DataUrl: string, cacheKey: string): Promise<void> {
  try {
    const match = base64DataUrl.match(/^data:(.*?);base64,(.*)$/);
    if (!match) return;
    const mime = match[1];
    const base64 = match[2];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const blob = new Blob([bytes], { type: mime });
    await ensureCacheSpace(blob.size);
    await cacheImage(cacheKey, blob);
  } catch {}
}

/* 上传头像到 Supabase Storage，返回 CDN URL。失败则返回空字符串（不降级为 base64）。*/
export async function uploadAvatar(base64DataUrl: string, userId: string): Promise<string> {
  const startMs = Date.now();
  const sizeKb = base64DataUrl ? (base64DataUrl.length / 1024).toFixed(1) : "0";
  console.log(`[头像上传] 开始上传，userId: ${userId}，大小: ${sizeKb} KB`);

  if (base64DataUrl.startsWith("https://") && base64DataUrl.includes("supabase")) {
    console.log("[头像上传] 已是 Supabase URL，跳过上传:", base64DataUrl);
    return base64DataUrl;
  }
  if (!base64DataUrl.startsWith("data:")) {
    console.warn("[头像上传] 非 base64 数据，返回空");
    return "";
  }

  try {
    const { data: session } = await sb.auth.getSession();
    if (!session?.session) {
      console.warn("[头像上传] 未登录，无法上传到 Storage");
      return "";
    }
  } catch (e: any) {
    console.error("[头像上传] 获取 session 失败:", e?.message || e);
    return "";
  }

  const match = base64DataUrl.match(/^data:(.*?);base64,(.*)$/);
  if (!match) {
    console.warn("[头像上传] base64 格式解析失败");
    return "";
  }
  const base64 = match[2];

  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

    const path = `avatars/${userId}.jpg`;
    console.log(`[头像上传] 准备上传到 Storage: ${BUCKET}/${path}，${bytes.length} bytes`);
    const { data: uploadData, error } = await sb.storage.from(BUCKET).upload(path, bytes, {
      upsert: true,
      contentType: "image/jpeg",
    });
    if (error) {
      console.error("[头像上传] Storage 上传失败:", error.message, error);
      return "";
    }
    const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
    console.log(`[头像上传] Storage 上传成功，URL: ${data.publicUrl}，耗时 ${Date.now() - startMs}ms`);
    return data.publicUrl;
  } catch (e: any) {
    console.error("[头像上传] Storage 上传异常:", e?.message || e, e);
    return "";
  }
}

export async function uploadToStorage(
  base64DataUrl: string,
  itemId: string,
  variant: "main" | "transparent" = "main"
): Promise<string> {
  // 已是云端 URL
  if (base64DataUrl.startsWith("https://") && base64DataUrl.includes("supabase")) {
    return base64DataUrl;
  }

  // 本地引用（未登录时存的）：未登录保持引用；已登录解析后上传云端（登录自动把本地图推上云）
  if (base64DataUrl.startsWith(LOCAL_PREFIX)) {
    const key = base64DataUrl.slice(LOCAL_PREFIX.length);
    const { data: session } = await sb.auth.getSession().catch(() => ({ data: {} as any }));
    if (!session?.session) return base64DataUrl; // 仍未登录 → 保持本地引用
    const blob = await getCachedBlob(key);
    if (!blob) return base64DataUrl; // 取不到 → 保留引用
    const ext = blob.type.includes("png") ? "png" : "jpg";
    const path = `${itemId}/${variant}.${ext}`;
    const { error } = await sb.storage.from(BUCKET).upload(path, blob, {
      upsert: true,
      contentType: blob.type,
    });
    if (error) { console.warn("Storage upload failed:", error.message); return base64DataUrl; }
    const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
    cacheImage(cacheKeyFromUrl(data.publicUrl), blob).catch(() => {});
    return data.publicUrl;
  }

  const match = base64DataUrl.match(/^data:(.*?);base64,(.*)$/);
  if (!match) return base64DataUrl; // 非 base64 且非云端 → 原样返回

  // 未登录：写入 IndexedDB，返回本地引用（不再让大 base64 进 localStorage JSON）
  // 与 uploadAvatar 写法一致——直接查 session，不依赖未接线的 isLoggedIn()。
  const { data: session } = await sb.auth.getSession().catch(() => ({ data: {} as any }));
  if (!session?.session) {
    try {
      const mime = match[1];
      const base64 = match[2];
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: mime });
      const key = `local_${itemId}_${variant}`;
      await ensureCacheSpace(blob.size);
      await cacheImage(key, blob);
      console.log("[uploadToStorage] 未登录，图片存 IndexedDB，返回本地引用:", key);
      return `${LOCAL_PREFIX}${key}`;
    } catch (e) {
      console.warn("[uploadToStorage] IndexedDB 写入失败，回退 base64:", e);
      return base64DataUrl;
    }
  }

  // 已登录：上传云端（原有逻辑）
  const mime = match[1];
  const base64 = match[2];
  const ext = mime.includes("jpeg") || mime.includes("jpg") ? "jpg" : "png";

  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

    const path = `${itemId}/${variant}.${ext}`;
    const { error } = await sb.storage.from(BUCKET).upload(path, bytes, {
      upsert: true,
      contentType: mime,
    });

    if (error) {
      console.warn("Storage upload failed:", error.message);
      return base64DataUrl; // fallback to base64
    }

    const { data } = sb.storage.from(BUCKET).getPublicUrl(path);

    // 上传成功后 → 本地缓存缩略图，离线可查看
    const cacheKey = cacheKeyFromUrl(data.publicUrl);
    downsampleBase64(base64DataUrl, CACHE_MAX_WIDTH).then((downsampled) => {
      cacheToLocal(downsampled, cacheKey);
    }).catch(() => {});

    return data.publicUrl;
  } catch (e) {
    console.warn("Storage upload error:", e);
    return base64DataUrl;
  }
}

// ── 判断登录状态 ──
let _authCheck: (() => boolean) | null = null;
export function setAuthChecker(fn: () => boolean) { _authCheck = fn; }
export function isLoggedIn(): boolean { return _authCheck?.() ?? false; }

async function uid(): Promise<string | null> {
  try {
    const { data } = await sb.auth.getSession();
    return data.session?.user?.id ?? null;
  } catch { return null; }
}

// ═══════════ Wardrobe ═══════════
export async function saveWardrobe(items: ClothingItem[]): Promise<void> {
  const u = await uid();
  if (!u) return saveLocalWardrobe(items);

  try {
    await sb.from(TABLES.WARDROBE).delete().eq("user_id", u);
    const rows = items.map((item) => ({ ...item, user_id: u }));
    const batch = [];
    for (let i = 0; i < rows.length; i += 100) {
      batch.push(sb.from(TABLES.WARDROBE).insert(rows.slice(i, i + 100)));
    }
    await Promise.all(batch);
  } catch (e) {
    console.warn("Cloud sync wardrobe failed, fallback to local:", e);
    saveLocalWardrobe(items);
  }
}

export async function getWardrobe(): Promise<ClothingItem[]> {
  const u = await uid();
  if (!u) return loadWardrobe();

  try {
    const { data } = await sb.from(TABLES.WARDROBE).select("*").eq("user_id", u).order("created_at", { ascending: false });
    if (data && data.length > 0) return data as ClothingItem[];
  } catch (e) {
    console.warn("Cloud load wardrobe failed, fallback to local:", e);
  }
  return loadWardrobe();
}

// ═══════════ Outfits ═══════════
export async function saveOutfits(records: OutfitRecord[]): Promise<void> {
  const u = await uid();
  if (!u) return saveLocalOutfits(records);

  try {
    await sb.from(TABLES.OUTFITS).delete().eq("user_id", u);
    const rows = records.map((r) => ({ ...r, user_id: u }));
    const batch = [];
    for (let i = 0; i < rows.length; i += 50) {
      batch.push(sb.from(TABLES.OUTFITS).insert(rows.slice(i, i + 50)));
    }
    await Promise.all(batch);
  } catch (e) {
    console.warn("Cloud sync outfits failed:", e);
    saveLocalOutfits(records);
  }
}

export async function getOutfits(): Promise<OutfitRecord[]> {
  const u = await uid();
  if (!u) return loadOutfits();

  try {
    const { data } = await sb.from(TABLES.OUTFITS).select("*").eq("user_id", u).order("date", { ascending: false });
    if (data && data.length > 0) return data as OutfitRecord[];
  } catch (e) {
    console.warn("Cloud load outfits failed:", e);
  }
  return loadOutfits();
}

// ═══════════ Favorites ═══════════
export async function saveFavorites(records: FavoriteRecord[]): Promise<void> {
  const u = await uid();
  if (!u) return saveLocalFavorites(records);

  try {
    await sb.from(TABLES.FAVORITES).delete().eq("user_id", u);
    const rows = records.map((r) => ({ ...r, user_id: u }));
    if (rows.length > 0) await sb.from(TABLES.FAVORITES).insert(rows);
  } catch (e) {
    saveLocalFavorites(records);
  }
}

export async function getFavorites(): Promise<FavoriteRecord[]> {
  const u = await uid();
  if (!u) return loadFavorites();

  try {
    const { data } = await sb.from(TABLES.FAVORITES).select("*").eq("user_id", u).order("date", { ascending: false });
    if (data && data.length > 0) return data as FavoriteRecord[];
  } catch {}
  return loadFavorites();
}

// ═══════════ Profile ═══════════
export async function saveUserProfile(profile: UserProfile): Promise<void> {
  const u = await uid();
  if (!u) return saveLocalProfile(profile);

  try {
    await sb.from(TABLES.PROFILES).upsert({ ...profile, user_id: u }, { onConflict: "user_id" });
  } catch {
    saveLocalProfile(profile);
  }
}

export async function getUserProfile(): Promise<UserProfile> {
  const u = await uid();
  if (!u) return loadProfile();

  try {
    const { data } = await sb.from(TABLES.PROFILES).select("*").eq("user_id", u).maybeSingle();
    if (data) return data as UserProfile;
  } catch {}
  return loadProfile();
}

// ═══════════ 迁移：本地 → 云端 ═══════════
export async function syncLocalToCloud(): Promise<{ success: number; failed: number }> {
  let success = 0, failed = 0;
  const u = await uid();
  if (!u) return { success, failed };

  const tasks: Promise<void>[] = [];

  // Outfits
  const localOutfits = loadOutfits();
  if (localOutfits.length) {
    tasks.push(
      (async () => {
        try {
          await sb.from(TABLES.OUTFITS).delete().eq("user_id", u);
          await sb.from(TABLES.OUTFITS).insert(localOutfits.map((r) => ({ ...r, user_id: u })));
          success += localOutfits.length;
        } catch { failed += localOutfits.length; }
      })()
    );
  }

  // Favorites
  const localFavs = loadFavorites();
  if (localFavs.length) {
    tasks.push(
      (async () => {
        try {
          await sb.from(TABLES.FAVORITES).delete().eq("user_id", u);
          await sb.from(TABLES.FAVORITES).insert(localFavs.map((r) => ({ ...r, user_id: u })));
          success += localFavs.length;
        } catch { failed += localFavs.length; }
      })()
    );
  }

  // Wardrobe
  const localWardrobe = loadWardrobe();
  if (localWardrobe.length) {
    tasks.push(
      (async () => {
        try {
          await sb.from(TABLES.WARDROBE).delete().eq("user_id", u);
          await sb.from(TABLES.WARDROBE).insert(localWardrobe.map((r) => ({ ...r, user_id: u })));
          success += localWardrobe.length;
        } catch { failed += localWardrobe.length; }
      })()
    );
  }

  await Promise.allSettled(tasks);
  return { success, failed };
}

export async function restoreCloudToLocal(): Promise<number> {
  const u = await uid();
  if (!u) return 0;

  try {
    const { data: outfits } = await sb.from(TABLES.OUTFITS).select("*").eq("user_id", u);
    if (outfits) saveLocalOutfits(outfits as OutfitRecord[]);

    const { data: favs } = await sb.from(TABLES.FAVORITES).select("*").eq("user_id", u);
    if (favs) saveLocalFavorites(favs as FavoriteRecord[]);

    const { data: wardrobe } = await sb.from(TABLES.WARDROBE).select("*").eq("user_id", u);
    if (wardrobe) saveLocalWardrobe(wardrobe as ClothingItem[]);

    return (outfits?.length ?? 0) + (favs?.length ?? 0) + (wardrobe?.length ?? 0);
  } catch {
    return 0;
  }
}
