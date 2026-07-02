/**
 * Profile cloud sync — Supabase profiles table + localStorage fallback + backup.
 */

import { sb, AUTH_TEST_MODE } from "@/lib/supabase";
import { safeSetItem } from "@/lib/storageGuard";
import { type UserProfile, loadProfiles, saveProfiles, loadSettings } from "@/lib/store";

const BACKUP_KEY = "sk_pro…ckup";

async function isLoggedIn(): Promise<boolean> {
  if (AUTH_TEST_MODE) return true;
  try { const { data } = await sb.auth.getSession(); return !!data.session; }
  catch { return false; }
}

function profileId(): string {
  try { return loadSettings().activeProfileId || "default"; }
  catch { return "default"; }
}

function backupLocal(p: UserProfile[]) {
  safeSetItem(BACKUP_KEY, JSON.stringify(p));
}

// ── Cloud CRUD ──

export async function fetchProfileFromCloud(phoneId: string): Promise<UserProfile | null> {
  if (!(await isLoggedIn())) return null;
  try {
    const { data, error } = await sb.from("profiles").select("*").eq("user_id", phoneId).maybeSingle();
    if (error) { console.error("[profileSync] fetch 失败:", error.message, error); return null; }
    if (!data) { console.log("[profileSync] fetch: 无记录, user_id:", phoneId); return null; }
    console.log("[profileSync] fetch 成功:", data.user_id, data.name);
    return {
      id: data.user_id, name: data.name || "自己", bio: data.bio || "",
      avatarUrl: data.avatar_url || "", gender: data.gender || "female",
      height: data.height || 165, weight: data.weight || 55,
      bodyType: data.body_type || undefined,
      shoulder: data.shoulder || undefined,
      bust: data.bust || undefined,
      waist: data.waist || undefined,
      hip: data.hip || undefined,
      styleTags: data.style_tags || [],
      customStyleTags: data.custom_style_tags || [],
      customScenes: data.custom_scenes || [],
    };
  } catch (e: any) {
    console.error("[profileSync] fetch 异常:", e?.message || e);
    return null;
  }
}

export async function saveProfileToCloud(p: UserProfile): Promise<boolean> {
  const loggedIn = await isLoggedIn();
  if (!loggedIn) { console.warn("[profileSync] save 跳过: 未登录"); return false; }

  const payload = {
    user_id: p.id, name: p.name || "自己", bio: p.bio || "",
    avatar_url: p.avatarUrl || "", gender: p.gender || "female",
    height: p.height || 165, weight: p.weight || 55,
    body_type: p.bodyType || null,
    shoulder: p.shoulder || null,
    bust: p.bust || null,
    waist: p.waist || null,
    hip: p.hip || null,
    style_tags: p.styleTags || [],
    custom_style_tags: p.customStyleTags || [],
    custom_scenes: p.customScenes || [],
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
  } catch (e: any) {
    console.error("[profileSync] upsert 异常:", e?.message || e, e);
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
      try { saveProfiles(locals); } catch (e: any) { console.error("[profileSync] 本地缓存更新失败:", e?.message || e); }
      return cloud;
    }
  }
  const locals = loadProfiles();
  return locals.find((p) => p.id === pid) || locals[0];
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
      try {
        saveProfiles(locals);
        console.log("[profileSync] 本地缓存更新成功");
      } catch (e: any) {
        console.error("[profileSync] 本地缓存更新失败:", e?.message || e);
      }
      return confirmed;
    }
    console.warn("[profileSync] upsert 成功但 fetch 确认失败，回退到本地");
  } else {
    console.warn("[profileSync] 云端保存失败，仅写本地");
  }

  const locals = loadProfiles();
  const idx = locals.findIndex((x) => x.id === p.id);
  if (idx >= 0) locals[idx] = p; else locals.push(p);
  try { saveProfiles(locals); } catch {}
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
  try { saveProfiles(locals); } catch {}
}
