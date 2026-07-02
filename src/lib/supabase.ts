import { createClient } from "@supabase/supabase-js";

// 替换为你的 Supabase 项目 URL 和 anon key
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "https://reuwxtgthqnmjagmhrqa.supabase.co";
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJldXd4dGd0aHFubWphZ21ocnFhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI0ODMzNzQsImV4cCI6MjA5ODA1OTM3NH0.qgSQGOopcyAa0vo0KQiN7IDzJIs_9faZ8Jfr-M7vmDk";

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

// 测试模式标志：上线前改为 false
export const AUTH_TEST_MODE = false;
export const TEST_VERIFICATION_CODE = "123456";

export function maskPhone(phone: string): string {
  if (!phone || phone.length < 7) return phone;
  return phone.slice(0, 3) + "****" + phone.slice(-4);
}

// ═══════════ 登录账号记忆 ═══════════
const SAVED_ACCOUNTS_KEY = "sk_saved_accounts";

export interface SavedAccount {
  phone: string;      // 完整手机号，如 +8613800138000
  lastLoginAt: number; // timestamp
}

export function loadSavedAccounts(): SavedAccount[] {
  try {
    const data = localStorage.getItem(SAVED_ACCOUNTS_KEY);
    if (!data) return [];
    const arr = JSON.parse(data);
    return arr.filter((a: any) => a && typeof a.phone === "string" && a.phone.length > 0);
  } catch {
    return [];
  }
}

export function saveAccount(phone: string): void {
  const accounts = loadSavedAccounts();
  const idx = accounts.findIndex((a) => a.phone === phone);
  if (idx >= 0) {
    accounts[idx].lastLoginAt = Date.now();
  } else {
    accounts.push({ phone, lastLoginAt: Date.now() });
  }
  // 按最近登录排序，最多保留 5 条
  accounts.sort((a, b) => b.lastLoginAt - a.lastLoginAt);
  try {
    safeSetItem(SAVED_ACCOUNTS_KEY, JSON.stringify(accounts.slice(0, 5)));
  } catch { /* 忽略 */ }
}

export function removeAccount(phone: string): void {
  const accounts = loadSavedAccounts().filter((a) => a.phone !== phone);
  try {
    safeSetItem(SAVED_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch { /* 忽略 */ }
}

// 运营所需表名
export const TABLES = {
  OUTFITS: "outfits",
  WARDROBE: "wardrobe",
  FAVORITES: "favorites",
  PROFILES: "profiles",
  SCENES: "custom_scenes",
  CATEGORIES: "custom_categories",
  MATERIALS: "custom_materials",
} as const;
