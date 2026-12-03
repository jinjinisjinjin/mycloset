import { mayWriteStorage, readStored, profileList } from "./storageIntegrity";
import { recordDiagnostic } from './diagnostics';
/** Storage pressure may evict downloaded model caches, never sole user photos,
 * avatars or unverified legacy image entries. Failed saves remain explicit. */

let onQuotaToast: ((msg: string) => void) | null = null;

/** Register a toast callback so the guard can show user-facing messages */
export function setQuotaToastHandler(handler: (msg: string) => void) {
  onQuotaToast = handler;
}

const imageCachePrefixes = [
  "sk_model_cache",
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
 * Remove only disposable downloaded model caches.
 * Returns true if cleanup was performed.
 */
function emergencyCleanup(): boolean {
  let cleaned = false;

  // Only known re-downloadable model files are disposable.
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
  if (!mayWriteStorage(key)) return false;
  try {
    const changed = localStorage.getItem(key) !== value;
    localStorage.setItem(key, value);
    if (changed && /^sk_(?:custom_|deleted_default_categories_)/.test(key)) queueMicrotask(() => window.dispatchEvent(new Event("configuration-changed")));
    return true;
  } catch (error: unknown) {
    if (isQuotaExceededError(error)) {
      recordDiagnostic('STORAGE_FULL');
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
    recordDiagnostic('STORAGE_UNAVAILABLE');
    if (onQuotaToast) {
      onQuotaToast("浏览器存储当前不可用，本次更改未保存，请稍后重试。");
    }
    return false;
  }
}

/**
 * Run once on app load: strip all base64 avatars from existing sk_profiles.
 */
export function inspectProfilesOnStartup(): void {
  // Historical entry point: inspect, never erase the only local avatar copy.
  if(localStorage.getItem("sk_profiles")!==null)readStored("sk_profiles",profileList,[]);
}
