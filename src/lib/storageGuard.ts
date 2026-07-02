/**
 * Safe localStorage wrapper — QuotaExceededError protection.
 *
 * All setItem calls go through here. On quota overflow:
 *   1. Strip base64 avatars from sk_profiles
 *   2. If still fails, clear all easily-redownloadable caches
 *   3. Show user-friendly toast
 */

let onQuotaToast: ((msg: string) => void) | null = null;

/** Register a toast callback so the guard can show user-facing messages */
export function setQuotaToastHandler(handler: (msg: string) => void) {
  onQuotaToast = handler;
}

const imageCachePrefixes = [
  "sk_model_cache",
  "sk_img_",
];

/**
 * Aggressive cleanup: strip base64 avatars, then nuke optional caches.
 * Returns true if cleanup was performed.
 */
function emergencyCleanup(): boolean {
  let cleaned = false;

  // 1. Strip base64 avatars from sk_profiles
  try {
    const raw = localStorage.getItem("sk_profiles");
    if (raw) {
      const profiles = JSON.parse(raw);
      let changed = false;
      for (const p of profiles) {
        if (p.avatarUrl && typeof p.avatarUrl === "string" && p.avatarUrl.startsWith("data:")) {
          p.avatarUrl = "";
          changed = true;
        }
      }
      if (changed) {
        localStorage.removeItem("sk_profiles"); // free space first
        localStorage.setItem("sk_profiles", JSON.stringify(profiles));
        cleaned = true;
      }
    }
  } catch {}

  // 2. Nuke image caches
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;
    for (const prefix of imageCachePrefixes) {
      if (key.startsWith(prefix)) {
        try { localStorage.removeItem(key); cleaned = true; } catch {}
        break;
      }
    }
  }

  return cleaned;
}

/**
 * Safe setItem: try write, on QuotaExceeded → emergency cleanup → retry.
 */
export function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e: any) {
    if (e.name === "QuotaExceededError" || e.code === 22 ||
        (e.message && e.message.includes("quota"))) {
      // Attempt emergency cleanup
      emergencyCleanup();
      try {
        localStorage.setItem(key, value);
        if (onQuotaToast) {
          onQuotaToast("设备存储空间不足，为保证正常使用，部分本地缓存已被清理。重要数据已保存至云端。");
        }
        return true;
      } catch {
        if (onQuotaToast) {
          onQuotaToast("存储空间严重不足，请清理设备空间后重试。");
        }
        return false;
      }
    }
    return false;
  }
}

/**
 * Run once on app load: strip all base64 avatars from existing sk_profiles.
 */
export function cleanProfilesOnStartup(): void {
  try {
    const raw = localStorage.getItem("sk_profiles");
    if (!raw) return;
    const profiles = JSON.parse(raw);
    let changed = false;
    for (const p of profiles) {
      if (p.avatarUrl && typeof p.avatarUrl === "string" && p.avatarUrl.startsWith("data:")) {
        p.avatarUrl = "";
        changed = true;
      }
    }
    if (changed) {
      localStorage.removeItem("sk_profiles");
      localStorage.setItem("sk_profiles", JSON.stringify(profiles));
      console.log("[storageGuard] Cleaned base64 avatars from sk_profiles");
    }
  } catch {}
}
