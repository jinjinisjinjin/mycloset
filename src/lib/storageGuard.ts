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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isQuotaExceededError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "QuotaExceededError") return true;
  if (!isRecord(error)) return false;
  return error.name === "QuotaExceededError" || error.code === 22 ||
    (typeof error.message === "string" && error.message.toLowerCase().includes("quota"));
}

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
      const profiles: unknown = JSON.parse(raw);
      if (!Array.isArray(profiles)) {
        console.warn("[storageGuard] sk_profiles 不是数组，跳过头像清理");
      } else {
        let changed = false;
        for (const p of profiles) {
          if (isRecord(p) && typeof p.avatarUrl === "string" && p.avatarUrl.startsWith("data:")) {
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
    }
  } catch (error: unknown) {
    console.warn("[storageGuard] 清理本地头像失败:", error);
  }

  // 2. Nuke image caches
  const removableKeys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && imageCachePrefixes.some((prefix) => key.startsWith(prefix))) {
      removableKeys.push(key);
    }
  }
  for (const key of removableKeys) {
    try {
      localStorage.removeItem(key);
      cleaned = true;
    } catch (error: unknown) {
      console.warn(`[storageGuard] 删除可重建缓存失败: ${key}`, error);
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
  } catch (error: unknown) {
    if (isQuotaExceededError(error)) {
      // Attempt emergency cleanup
      emergencyCleanup();
      try {
        localStorage.setItem(key, value);
        if (onQuotaToast) {
          onQuotaToast("设备存储空间不足，已清理可重新下载的缓存；本次数据已保存到当前设备。");
        }
        return true;
      } catch (retryError: unknown) {
        console.error(`[storageGuard] 清理后仍无法保存: ${key}`, retryError);
        if (onQuotaToast) {
          onQuotaToast("存储空间严重不足，本次更改未保存，请清理设备空间后重试。");
        }
        return false;
      }
    }
    console.error(`[storageGuard] 浏览器存储写入失败: ${key}`, error);
    if (onQuotaToast) {
      onQuotaToast("浏览器存储当前不可用，本次更改未保存，请稍后重试。");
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
    const profiles: unknown = JSON.parse(raw);
    if (!Array.isArray(profiles)) {
      console.warn("[storageGuard] sk_profiles 不是数组，跳过启动清理");
      return;
    }
    let changed = false;
    for (const p of profiles) {
      if (isRecord(p) && typeof p.avatarUrl === "string" && p.avatarUrl.startsWith("data:")) {
        p.avatarUrl = "";
        changed = true;
      }
    }
    if (changed) {
      localStorage.removeItem("sk_profiles");
      localStorage.setItem("sk_profiles", JSON.stringify(profiles));
      console.log("[storageGuard] Cleaned base64 avatars from sk_profiles");
    }
  } catch (error: unknown) {
    console.warn("[storageGuard] 启动清理头像失败:", error);
  }
}
