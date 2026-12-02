import { resetStorageIntegrityMemory } from "./storageIntegrity";
import { clearRecoverySnapshots } from "./recoveryJournal";
import { NativeDataProtection } from "./nativeDataProtection";
/**
 * 注销账号：本地数据全清
 * 云端数据由 Edge Function delete-account 删除；这里只负责本机残留。
 */
import { Preferences } from "@capacitor/preferences";
import { Capacitor } from "@capacitor/core";
import { clearAllImageCache } from "./imageCache";

/** 清掉本机所有业务数据（localStorage + Capacitor Preferences + IndexedDB 图片缓存） */
export async function clearAllLocalAccountData(): Promise<boolean> {
  let cleared = true;
  // 1) localStorage：业务数据键统一以 sk_ 开头；另外清掉几个独立的标记键。
  try {
    const extraKeys = [
      "wardrobe_photo_guide_seen",
      "ai_model_downloaded_v170_quint8",
      "mycloset:module-reload-attempted",
    ];
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (key.startsWith("sk_") || /^sb-.+-auth-token(?:-code-verifier)?$/.test(key) || extraKeys.includes(key)) toRemove.push(key);
    }
    toRemove.forEach((key) => localStorage.removeItem(key));
  } catch (error) {
    cleared = false;
    console.warn("[accountDeletion] 清理 localStorage 失败", error);
  }

  // 2) Capacitor Preferences（原生端登录态、会话等也存这里）
  try {
    if (Capacitor.isNativePlatform()) {
      await NativeDataProtection.clearSessions();
      const { keys } = await Preferences.keys();
      for (const key of keys) {
        await Preferences.remove({ key });
      }
    }
  } catch (error) {
    cleared = false;
    console.warn("[accountDeletion] 清理 Preferences 失败", error);
  }

  // 3) IndexedDB 图片缓存
  try {
    await clearAllImageCache();
    await clearRecoverySnapshots();
  } catch (error) {
    cleared = false;
    console.warn("[accountDeletion] 清理图片缓存失败", error);
  }
  resetStorageIntegrityMemory();
  return cleared;
}
