import { syncConfiguration } from "@/lib/configurationSync";
import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { syncLocalToCloud } from "@/lib/storage";
import { syncProfileOnLogin } from "@/lib/profileSync";
import { isCloudSyncEnabled, syncScope } from "@/lib/syncPreference";
import { recordDiagnostic } from '@/lib/diagnostics';

export default function CloudSync() {
  const { user } = useAuth();

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let syncing = false;
    let retryRequested = false;
    const sync = async () => {
      if (cancelled || !isCloudSyncEnabled() || !navigator.onLine) return;
      if (syncing) { retryRequested = true; return; }
      syncing = true;
      try {
        await syncConfiguration();
        await syncProfileOnLogin(syncScope());
        if (!cancelled) {
          const result = await syncLocalToCloud(true);
          if (result.failed) recordDiagnostic('CLOUD_SYNC_PARTIAL');
        }
      } catch (error: unknown) {
        recordDiagnostic('CLOUD_SYNC_FAILED');
        console.warn("[云同步] 本机数据保留，等待重试", error);
      } finally {
        syncing = false;
        if (retryRequested && !cancelled) {
          retryRequested = false;
          void sync();
        }
      }
    };
    void sync();
    const retry = () => { void sync(); };
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", retry);
    window.addEventListener("cloud-sync-changed", retry);
    window.addEventListener("configuration-changed", retry);
    return () => {
      cancelled = true;
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", retry);
      window.removeEventListener("cloud-sync-changed", retry);
      window.removeEventListener("configuration-changed", retry);
    };
  }, [user?.id]);

  return null;
}
