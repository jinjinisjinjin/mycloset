/**
 * Profile cloud sync — Supabase profiles table + localStorage fallback + backup.
 */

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
  try {
    const { data, error } = await sb.auth.getSession();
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
    if (!data) { console.log("[profileSync] fetch: 无记录, user_id:", profileUserId); return null; }
    const row = data as ProfileRow;
    console.log("[profileSync] fetch 成功:", row.user_id, row.name);
    return {
      id: row.user_id, name: row.name || "自己", bio: row.bio || "",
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

export async function saveProfileToCloud(p: UserProfile): Promise<boolean> {
  const loggedIn = await isLoggedIn();
  if (!loggedIn) { console.warn("[profileSync] save 跳过: 未登录"); return false; }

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
  console.log("[profileSync] 准备 upsert profiles:", JSON.stringify(payload));

  try {
    const { error } = await sb.from("profiles").upsert(payload, { onConflict: "user_id" });
    if (error) {
      console.error("[profileSync] upsert 失败:", error.message, error.code, error.details, error);
      return false;
    }
    console.log("[profileSync] upsert 成功, user_id:", p.id);
    return true;
  } catch (error: unknown) {
    console.error("[profileSync] upsert 异常:", errorMessage(error), error);
    return false;
  }
}

// ── Synced read/write ──

export async function loadProfileSynced(): Promise<UserProfile> {
  const pid = profileId();
  console.log("[profileSync] loadProfileSynced, activeProfileId:", pid);
  if (pid !== "default" && (await isLoggedIn())) {
    const cloud = await fetchProfileFromCloud(pid);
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
    console.warn("[profileSync] restoring profile from local backup:", pid);
    const next = [recovered, ...locals.filter((profile) => profile.id !== pid)];
    saveProfiles(next);
    return recovered;
  }
  return locals[0];
}

export async function saveProfileSynced(p: UserProfile): Promise<UserProfile> {
  console.log("[profileSync] saveProfileSynced 开始, user_id:", p.id, "avatarUrl 长度:", p.avatarUrl?.length || 0);

  const cloudOk = await saveProfileToCloud(p);
  if (cloudOk) {
    const confirmed = await fetchProfileFromCloud(p.id);
    if (confirmed) {
      const locals = loadProfiles();
      backupLocal(locals);
      const idx = locals.findIndex((x) => x.id === p.id);
      if (idx >= 0) locals[idx] = confirmed; else locals.push(confirmed);
      if (saveProfiles(locals)) {
        console.log("[profileSync] 本地缓存更新成功");
      } else {
        console.error("[profileSync] 云端资料已保存，但写入本地缓存失败");
      }
      return confirmed;
    }
    console.warn("[profileSync] upsert 成功但 fetch 确认失败，回退到本地");
  } else {
    console.warn("[profileSync] 云端保存失败，仅写本地");
  }

  const locals = loadProfiles();
  backupLocal(locals);
  const idx = locals.findIndex((x) => x.id === p.id);
  if (idx >= 0) locals[idx] = p; else locals.push(p);
  const savedLocally = saveProfiles(locals);
  if (!savedLocally && !cloudOk) {
    throw new Error("个人资料未能保存到云端或本机，请清理存储空间后重试");
  }
  if (!savedLocally) {
    console.error("[profileSync] 云端资料已保存，但写入本地缓存失败");
  }
  return p;
}

export async function syncProfileOnLogin(phoneId: string): Promise<void> {
  if (!phoneId || phoneId === "default") return;
  const cloud = await fetchProfileFromCloud(phoneId);
  if (!cloud) return;
  const locals = loadProfiles();
  backupLocal(locals);
  const idx = locals.findIndex((x) => x.id === phoneId);
  if (idx >= 0) locals[idx] = cloud; else locals.push(cloud);
  if (!saveProfiles(locals)) {
    console.error("[profileSync] 登录同步已完成，但写入本地缓存失败");
  }
}
