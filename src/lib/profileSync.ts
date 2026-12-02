import { accountSession } from "./accountSession";
import { assertStorageHealthy } from "./storageIntegrity";
/**
 * Profile cloud sync — Supabase profiles table + localStorage fallback + backup.
 */

import { isCloudSyncEnabled } from "./syncPreference";
import { sb } from "@/lib/supabase";
import { safeSetItem } from "@/lib/storageGuard";
import { type UserProfile, loadProfiles, saveProfiles, loadSettings } from "@/lib/store";

const BACKUP_KEY = "sk_profiles_backup";

interface ProfileRow {
  user_id: string;
  name: string | null;
  bio: string | null;
  avatar_url: string | null;
  gender: string | null;
  height: number | null;
  weight: number | null;
  body_type: string | null;
  shoulder: number | null;
  bust: number | null;
  waist: number | null;
  hip: number | null;
  style_tags: string[] | null;
  custom_style_tags: string[] | null;
  custom_scenes: string[] | null;
  photo_url: string | null;
  digital_avatar_url: string | null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function isLoggedIn(): Promise<boolean> {
  loadProfiles(); assertStorageHealthy();
  if (!isCloudSyncEnabled()) return false;
  try {
    const session = await accountSession();
    const data = { session }; const error = null;
    if (error) {
      console.warn("[profileSync] 读取登录状态失败:", error.message);
      return false;
    }
    return Boolean(data.session);
  } catch (error: unknown) {
    console.warn("[profileSync] 读取登录状态失败:", errorMessage(error));
    return false;
  }
}

function profileId(): string {
  try { return loadSettings().activeProfileId || "default"; }
  catch { return "default"; }
}

function backupLocal(profiles: UserProfile[]): boolean {
  const saved = safeSetItem(BACKUP_KEY, JSON.stringify(profiles));
  if (!saved) console.warn("[profileSync] 写入资料备份失败");
  return saved;
}

function loadBackup(): UserProfile[] | null {
  try {
    const raw = localStorage.getItem(BACKUP_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const profiles = parsed.filter((value): value is UserProfile => {
      if (typeof value !== "object" || value === null) return false;
      const candidate = value as Record<string, unknown>;
      return typeof candidate.id === "string"
        && typeof candidate.name === "string"
        && typeof candidate.height === "number"
        && typeof candidate.weight === "number";
    });
    return profiles.length > 0 ? profiles : null;
  } catch (error: unknown) {
    console.warn("[profileSync] backup read failed:", errorMessage(error));
    return null;
  }
}

// ── Cloud CRUD ──

export async function fetchProfileFromCloud(profileUserId: string): Promise<UserProfile | null> {
  if (!(await isLoggedIn())) return null;
  try {
    const { data, error } = await sb.from("profiles").select("*").eq("user_id", profileUserId).maybeSingle();
    if (error) { console.error("[profileSync] fetch 失败:", error.message, error); return null; }
    let result = data;
    if (!result) {
      const digits = profileUserId.replace(/\D/g, "");
      const national = /^(?:86)?(1\d{10})$/.exec(digits)?.[1];
      if (national) {
        const fallback = await sb.from("profiles").select("*")
          .in("user_id", [national, `86${national}`, `+86${national}`])
          .order("updated_at", { ascending: false }).limit(1).maybeSingle();
        if (fallback.error) throw fallback.error;
        result = fallback.data;
      }
    }
    if (!result) return null;
    const row = result as ProfileRow;
    console.log("[profileSync] fetch 成功");
    return {
      id: profileUserId, name: row.name || "自己", bio: row.bio || "",
      avatarUrl: row.avatar_url || "", gender: row.gender === "male" ? "male" : "female",
      height: row.height ?? undefined, weight: row.weight ?? undefined,
      bodyType: row.body_type || undefined,
      shoulder: row.shoulder ?? undefined,
      bust: row.bust ?? undefined,
      waist: row.waist ?? undefined,
      hip: row.hip ?? undefined,
      styleTags: row.style_tags || [],
      customStyleTags: row.custom_style_tags || [],
      customScenes: row.custom_scenes || [],
      photoUrl: row.photo_url || "",
      digitalAvatarUrl: row.digital_avatar_url || "",
    };
  } catch (error: unknown) {
    console.error("[profileSync] fetch 异常:", errorMessage(error));
    return null;
  }
}

export async function saveProfileToCloud(profile: UserProfile): Promise<UserProfile | null> {
  const loggedIn = await isLoggedIn();
  if (!loggedIn || profile.id!==profileId()) return null;
  const session=await accountSession();if(!session)return null;
  const p={...profile};
  for(const field of ["avatarUrl","photoUrl","digitalAvatarUrl"] as const){
    if(!p[field]?.startsWith("local://"))continue;
    const {uploadToStorage}=await import("./storage");
    const url=await uploadToStorage(p[field]!,"profile","main",session.user.id);
    if(url.startsWith("local://")||url.startsWith("data:"))return null;
    p[field]=url;
  }
  if(profile.id!==profileId())return null;

  const payload = {
    user_id: p.id, name: p.name || "自己", bio: p.bio || "",
    avatar_url: p.avatarUrl || "", gender: p.gender || "female",
    height: p.height ?? null, weight: p.weight ?? null,
    body_type: p.bodyType || null,
    shoulder: p.shoulder || null,
    bust: p.bust || null,
    waist: p.waist || null,
    hip: p.hip || null,
    style_tags: p.styleTags || [],
    custom_style_tags: p.customStyleTags || [],
    custom_scenes: p.customScenes || [],
    photo_url: p.photoUrl || "",
    digital_avatar_url: p.digitalAvatarUrl || "",
  };


  try {
    const { error } = await sb.from("profiles").upsert(payload, { onConflict: "user_id" });
    if (error) {
      console.error("[profileSync] upsert 失败:", error.message, error.code, error.details, error);
      return null;
    }
    console.log("[profileSync] upsert 成功");
    return p;
  } catch (error: unknown) {
    console.error("[profileSync] upsert 异常:", errorMessage(error), error);
    return null;
  }
}

// ── Synced read/write ──

export async function loadProfileSynced(): Promise<UserProfile> {
  const pid = profileId();
  const revision = localStorage.getItem(`sk_profile_revision_${pid}`);
  console.log("[profileSync] loadProfileSynced");
  if (isProfilePending(pid)) return loadProfiles().find((profile) => profile.id === pid) || { id: pid, name: "自己" };
  if (pid !== "default" && (await isLoggedIn())) {
    const cloud = await fetchProfileFromCloud(pid);
    if (revision !== localStorage.getItem(`sk_profile_revision_${pid}`)) return loadProfiles().find((profile) => profile.id === pid) || { id: pid, name: "自己" };
    if (cloud) {
      const locals = loadProfiles();
      const idx = locals.findIndex((p) => p.id === pid);
      if (idx >= 0) locals[idx] = cloud; else locals.push(cloud);
      if (!saveProfiles(locals)) {
        console.error("[profileSync] 云端资料已读取，但写入本地缓存失败");
      }
      return cloud;
    }
  }
  const locals = loadProfiles();
  const local = locals.find((p) => p.id === pid);
  if (local) return local;
  const recovered = loadBackup()?.find((profile) => profile.id === pid);
  if (recovered) {
    console.warn("[profileSync] restoring profile from local backup");
    const next = [recovered, ...locals.filter((profile) => profile.id !== pid)];
    saveProfiles(next);
    return recovered;
  }
  return { id: pid, name: "自己" };
}

const profileWrites=new Map<string,Promise<UserProfile>>();
export function isProfilePending(id: string): boolean {
  return localStorage.getItem(`sk_profile_pending_${id}`)!==null || !!loadProfiles().find(p=>p.id===id)?.__pendingCloudSync;
}
export async function saveProfileSynced(p: UserProfile): Promise<UserProfile> {
  if(p.id!==profileId())throw new Error("账号已切换，请重新操作");
  const locals=loadProfiles();backupLocal(locals);
  const version=crypto.randomUUID();const pendingProfile={...p,__pendingCloudSync:version};
  // The queue marker lives atomically with the accepted profile. Running out of
  // space for a separate flag can never make the next cloud read erase an edit.
  if(!saveProfiles([...locals.filter(v=>v.id!==p.id),pendingProfile]))throw new Error("个人资料未能保存，请清理存储空间后重试");
  const pendingKey=`sk_profile_pending_${p.id}`;safeSetItem(pendingKey,version);safeSetItem(`sk_profile_revision_${p.id}`,version);
  const run=async()=>{
    const current=()=>loadProfiles().find(v=>v.id===p.id)||p;
    if(p.id!==profileId() || current().__pendingCloudSync!==version)return current();
    const portable=await saveProfileToCloud(pendingProfile);
    if(portable&&p.id===profileId()&&current().__pendingCloudSync===version){
      const clean={...portable};delete clean.__pendingCloudSync;
      if(saveProfiles(loadProfiles().map(v=>v.id===p.id?clean:v))){
        if(localStorage.getItem(pendingKey)===version)localStorage.removeItem(pendingKey);
        return clean;
      }
    }
    return current();
  };
  const before=profileWrites.get(p.id)||Promise.resolve(p);
  const task=before.catch(()=>p).then(run);profileWrites.set(p.id,task);
  try{return await task;}finally{if(profileWrites.get(p.id)===task)profileWrites.delete(p.id);}
}

export async function syncProfileOnLogin(phoneId: string): Promise<void> {
  if (!phoneId || phoneId === "default") return;
  if (isProfilePending(phoneId)) {
    const local = loadProfiles().find((profile) => profile.id === phoneId);
    if (local) await saveProfileSynced(local);
    return;
  }
  const revision = localStorage.getItem(`sk_profile_revision_${phoneId}`);
  const cloud = await fetchProfileFromCloud(phoneId);
  if (!cloud || revision !== localStorage.getItem(`sk_profile_revision_${phoneId}`)) return;
  const locals = loadProfiles();
  backupLocal(locals);
  const idx = locals.findIndex((x) => x.id === phoneId);
  if (idx >= 0) locals[idx] = cloud; else locals.push(cloud);
  if (!saveProfiles(locals)) {
    console.error("[profileSync] 登录同步已完成，但写入本地缓存失败");
  }
}
