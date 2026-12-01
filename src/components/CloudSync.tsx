import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { syncLocalToCloud } from "@/lib/storage";
import { syncProfileOnLogin } from "@/lib/profileSync";
import { isCloudSyncEnabled } from "@/lib/syncPreference";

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
        await syncProfileOnLogin(user.phone || user.id);
        if (!cancelled) await syncLocalToCloud(true);
      } catch (error: unknown) {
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
    return () => {
      cancelled = true;
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", retry);
      window.removeEventListener("cloud-sync-changed", retry);
    };
  }, [user?.id]);

  return null;
}
