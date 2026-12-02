import { accountSession } from "./accountSession";
import { assertStorageHealthy, readStored, record, stringList } from "./storageIntegrity";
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
  imageCacheGeneration,
} from "@/lib/imageCache";
import { syncInsert, syncLoad, flushWardrobeDeletes, initializeWardrobeSync } from "@/lib/sync";

// ── 图片存储 ──
const BUCKET = "clothing-images";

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

function base64ToBlob(base64DataUrl: string): Blob | null {
  const match = base64DataUrl.match(/^data:(.*?);base64,(.*)$/);
  if (!match) return null;
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: match[1] });
}

/** 原始本地图属于主数据：只有 IndexedDB 事务完成后才返回 local:// 引用。 */
async function persistOriginalLocally(
  base64DataUrl: string,
  itemId: string,
  variant: "main" | "transparent",
): Promise<string> {
  const blob = base64ToBlob(base64DataUrl);
  if (!blob) throw new Error("图片不是有效的 base64 数据");
  const key = `local_${itemId}_${variant}_${crypto.randomUUID()}`;
  await ensureCacheSpace(blob.size);
  await cacheImage(key, blob);
  return `${LOCAL_PREFIX}${key}`;
}

async function currentSession() {
  loadWardrobe(); loadOutfits(); loadFavorites(); assertStorageHealthy();
  if (!isCloudSyncEnabled()) return null;
  try {
    const session = await accountSession();
    const data = { session }; const error = null;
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

async function uploadOriginalBlob(blob:Blob,itemId:string,variant:string,accountId:string):Promise<string>{
 const scope=syncScope(),generation=imageCacheGeneration();
 const bytes=await blob.arrayBuffer();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
 const memoKey=`uploaded_${accountId}_${hash}`;
 const memo=await getCachedBlob(memoKey);
 if(memo){try{const url=JSON.parse(await memo.text()).url;
  if(typeof url==="string"&&url.startsWith(import.meta.env.VITE_SUPABASE_URL+"/storage/v1/object/public/clothing-images/"+accountId+"/"))return url;
 }catch{/* stale optional upload cache; original blob remains authoritative */}}
 const ext=blob.type.includes("png")?"png":blob.type.includes("webp")?"webp":"jpg";
 const path=`${accountId}/${itemId}/${variant}_${crypto.randomUUID()}.${ext}`;
 const {error}=await withTimeout(sb.storage.from(BUCKET).upload(path,blob,{upsert:false,contentType:blob.type}),20000,"图片上传超时，本机原图已保留");
 if(error)throw new Error("图片上传失败，本机原图已保留");
 const {data}=sb.storage.from(BUCKET).getPublicUrl(path);
 if(scope===syncScope()&&generation===imageCacheGeneration()){
  await cacheImage(memoKey,new Blob([JSON.stringify({url:data.publicUrl})],{type:"application/json"})).catch(()=>{});
  await cacheImage(`account_${scope}_${cacheKeyFromUrl(data.publicUrl)}`,blob).catch(()=>{});
 }
 return data.publicUrl;
}
export async function uploadToStorage(
 source:string,itemId:string,variant:"main"|"transparent"="main",expectedAccount?:string,
):Promise<string>{
 if(source.startsWith("https://")&&source.includes("supabase"))return source;
 const session=await currentSession();
 if(expectedAccount&&session?.user.id!==expectedAccount)return source;
 if(source.startsWith(LOCAL_PREFIX)){
  if(!session)return source;
  const blob=await getCachedBlob(source.slice(LOCAL_PREFIX.length));if(!blob)return source;
  try{return await uploadOriginalBlob(blob,itemId,variant,session.user.id);}catch{return source;}
 }
 const blob=base64ToBlob(source);if(!blob)return source;
 if(session){try{return await uploadOriginalBlob(blob,itemId,variant,session.user.id);}catch{/* preserve sole original before returning */}}
 try{return await persistOriginalLocally(source,itemId,variant);}catch{return source;}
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

async function uploadRecordMedia<T>(value:T,accountId:string):Promise<T>{
 const mapped=new Map<string,Promise<string>>();
 const imageFields=new Set(["imageUrl","transparentUrl","rendered3dUrl","thumbnail","avatarUrl","photoUrl","digitalAvatarUrl"]);
 async function walk(v:unknown):Promise<unknown>{
  if(Array.isArray(v))return Promise.all(v.map(walk));
  if(v&&typeof v==="object"){
   const result:Record<string,unknown>={};
   for(const [key,entry] of Object.entries(v)){
    if(imageFields.has(key)&&typeof entry==="string"&&entry.startsWith(LOCAL_PREFIX)){
     if(!mapped.has(entry))mapped.set(entry,uploadToStorage(entry,"records","main",accountId).then(url=>{if(url.startsWith(LOCAL_PREFIX)||url.startsWith("data:"))throw new Error("历史图片尚未上传，本机记录已保留");return url;}));
     result[key]=await mapped.get(entry);
    }else result[key]=await walk(entry);
   }
   return result;
  }
  return v;
 }
 return await walk(value) as T;
}

async function saveRecords(
  kind: "outfits" | "favorites",
  records: OutfitRecord[] | FavoriteRecord[],
  previous: OutfitRecord[] | FavoriteRecord[],
  localSaved: boolean,
): Promise<void> {
  const scope = syncScope();
  const key = recordSyncKey(kind, scope);
  if(!localSaved)throw new Error("本机空间不足，本次记录更改未保存，请清理后重试");
  const beforePending=localStorage.getItem(key);
  const revisionKey=`sk_records_revision_${kind}_${scope}`;
  const beforeRevision=localStorage.getItem(revisionKey);
  const oldPending = readStored<{deleted:string[]}>(key, v => record(v) && stringList(v.deleted), {deleted:[]});
  const identity = (record: OutfitRecord | FavoriteRecord) => kind === "favorites"
    ? favoriteRecordKey(record as FavoriteRecord) : record.date;
  const retained = new Set(records.map(identity));
  const deleted = [...new Set([...oldPending.deleted, ...previous.map(identity)])]
    .filter((key) => !retained.has(key));
  const version = crypto.randomUUID();
  const pending = JSON.stringify({ version, deleted });
  safeSetItem(`sk_records_revision_${kind}_${scope}`, version);
  const pendingSaved = safeSetItem(key, pending);
  if(!pendingSaved){
    // Undo the synchronous staging write where possible. If storage itself is
    // unavailable, invalidate the baseline so no later empty-cloud read can
    // overwrite the remaining local snapshot without first reserving a queue.
    try{
      if(beforeRevision===null)localStorage.removeItem(revisionKey);else localStorage.setItem(revisionKey,beforeRevision);
      if(beforePending===null)localStorage.removeItem(key);else localStorage.setItem(key,beforePending);
      if(kind==="outfits")saveLocalOutfits(previous as OutfitRecord[]);else saveLocalFavorites(previous as FavoriteRecord[]);
    }catch{/* local snapshot remains protected by the invalidated baseline */}
    finally{localStorage.removeItem(`sk_records_sync_initialized_${kind}_${scope}`);}
    throw new Error("同步队列未能保存，已保留原记录，请清理存储空间后重试");
  }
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
    const portable=await uploadRecordMedia(records,session.user.id);
    if(scope!==syncScope())throw new Error("账号已切换，本机记录已保留");
    const { error } = await sb.rpc("save_account_records", {
      record_kind: kind, records:portable, deleted_dates: deleted, expected_account_id: session.user.id,
    });
    assertNoSupabaseError(error, localSaved ? "云端同步失败，本机记录已保留" : "本机和云端均未保存，请检查网络和存储空间");
    if (scope===syncScope()&&localStorage.getItem(key)===pending){
      const saved=kind==="outfits"?saveLocalOutfits(portable as OutfitRecord[]):saveLocalFavorites(portable as FavoriteRecord[]);
      if(!saved)throw new Error("云端已保存，本机空间不足，仍保留待重试状态");
      localStorage.removeItem(key);
    }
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
  loadOutfits(); assertStorageHealthy();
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
  loadFavorites(); assertStorageHealthy();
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
  if (!await uid()) throw new Error("无法验证登录状态，请检查网络并重新登录。本机数据已保留");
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
      failed += Math.max(1,localOutfits.length);
    }
  }

  const localFavorites = loadFavorites();
  if (hasPendingRecords("favorites") || (!pendingOnly && localFavorites.length > 0)) {
    try {
      await saveFavorites(localFavorites);
      success += localFavorites.length;
    } catch (error: unknown) {
      console.warn("[storage] 本地收藏同步失败:", error);
      failed += Math.max(1,localFavorites.length);
    }
  }

  const pendingItems = new Set<string>(readStored<string[]>(`sk_pending_wardrobe_${syncScope()}`,stringList,[]));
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
