import { Preferences } from "@capacitor/preferences";
import { Capacitor } from "@capacitor/core";

const isNative = Capacitor.isNativePlatform();

export async function getSessionItem(key: string): Promise<string | null> {
  try {
    if (isNative) {
      const { value } = await Preferences.get({ key });
      return value;
    }
    return localStorage.getItem(key);
  } catch (e) {
    console.warn(`[sessionStorage] 读取 ${key} 失败`, e);
    return null;
  }
}

export async function setSessionItem(key: string, value: string): Promise<void> {
  try {
    if (isNative) {
      await Preferences.set({ key, value });
    } else {
      localStorage.setItem(key, value);
    }
  } catch (e) {
    console.warn(`[sessionStorage] 写入 ${key} 失败`, e);
  }
}

export async function removeSessionItem(key: string): Promise<void> {
  try {
    if (isNative) {
      await Preferences.remove({ key });
    } else {
      localStorage.removeItem(key);
    }
  } catch (e) {
    console.warn(`[sessionStorage] 删除 ${key} 失败`, e);
  }
}
