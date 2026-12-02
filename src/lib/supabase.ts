import { getSessionItem,setSessionItem,removeSessionItem } from "./sessionStorage";
import { createClient } from "@supabase/supabase-js";
import { safeSetItem } from "@/lib/storageGuard";

// Supabase 项目 URL / anon key：必须来自环境变量，缺失即报错，禁止写死兜底
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error("缺少环境变量 VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY，请在 .env 或部署平台中配置");
}

export const AUTH_STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storage: {getItem:getSessionItem,setItem:setSessionItem,removeItem:removeSessionItem},
    // 必须开启：微信等 OAuth 登录跳回时，客户端要从 URL 里解析登录态
    detectSessionInUrl: true,
  },
});

export function maskPhone(phone: string): string {
  const national = phone.replace(/^\+?86(?=1\d{10}$)/, "");
  if (!national || national.length < 7) return national;
  return national.slice(0, 3) + "****" + national.slice(-4);
}

// ═══════════ 登录账号记忆 ═══════════
const SAVED_ACCOUNTS_KEY = "sk_saved_accounts";

export interface SavedAccount {
  phone: string;      // 完整手机号，如 +8613800138000
  lastLoginAt: number; // timestamp
  avatarUrl?: string; // 头像 URL（登录/编辑头像时更新）
}

function normalizeChinesePhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  const national = digits.startsWith("86") && digits.length === 13 ? digits.slice(2) : digits;
  return /^1[3-9]\d{9}$/.test(national) ? `+86${national}` : null;
}

export function loadSavedAccounts(): SavedAccount[] {
  try {
    const data = localStorage.getItem(SAVED_ACCOUNTS_KEY);
    if (!data) return [];
    const arr = JSON.parse(data);
    if (!Array.isArray(arr)) return [];
    const unique = new Map<string, SavedAccount>();
    for (const item of arr) {
      if (!item || typeof item.phone !== "string") continue;
      const phone = normalizeChinesePhone(item.phone);
      if (!phone) continue;
      const lastLoginAt = Number.isFinite(item.lastLoginAt) ? item.lastLoginAt : 0;
      const previous = unique.get(phone);
      if (!previous || lastLoginAt > previous.lastLoginAt) unique.set(phone, { phone, lastLoginAt });
    }
    return Array.from(unique.values()).sort((a, b) => b.lastLoginAt - a.lastLoginAt).slice(0, 5);
  } catch {
    return [];
  }
}

export function saveAccount(phone: string, avatarUrl?: string): void {
  const normalized = normalizeChinesePhone(phone);
  if (!normalized) return;
  const accounts = loadSavedAccounts();
  const idx = accounts.findIndex((a) => a.phone === normalized);
  if (idx >= 0) {
    accounts[idx].lastLoginAt = Date.now();
    if (avatarUrl !== undefined) accounts[idx].avatarUrl = avatarUrl;
  } else {
    accounts.push({ phone: normalized, lastLoginAt: Date.now(), avatarUrl });
  }
  // 按最近登录排序，最多保留 5 条
  accounts.sort((a, b) => b.lastLoginAt - a.lastLoginAt);
  try {
    safeSetItem(SAVED_ACCOUNTS_KEY, JSON.stringify(accounts.slice(0, 5)));
  } catch { /* 忽略 */ }
}

export function removeAccount(phone: string): void {
  const normalized = normalizeChinesePhone(phone);
  const accounts = loadSavedAccounts().filter((a) => a.phone !== normalized);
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
