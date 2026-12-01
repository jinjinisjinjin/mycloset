import { loadSettings } from "./store";
import { safeSetItem } from "./storageGuard";

export function syncScope(): string {
  return loadSettings().activeProfileId || "default";
}

export function isCloudSyncEnabled(scope = syncScope()): boolean {
  return localStorage.getItem(`sk_cloud_sync_${scope}`) !== "false";
}

export function setCloudSyncEnabled(enabled: boolean): boolean {
  const saved = safeSetItem(`sk_cloud_sync_${syncScope()}`, String(enabled));
  if (saved) window.dispatchEvent(new Event("cloud-sync-changed"));
  return saved;
}
