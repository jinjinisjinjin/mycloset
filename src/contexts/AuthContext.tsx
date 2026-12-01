import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from "react";
import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
  isAuthError,
  type Session,
  type User,
} from "@supabase/supabase-js";
import { sb, removeAccount, saveAccount } from "@/lib/supabase";
import { safeSetItem } from "@/lib/storageGuard";
import { getSessionItem, removeSessionItem, setSessionItem } from "@/lib/sessionStorage";
import { setActiveProfileId, migrateAccountScope } from "@/lib/store";
import { syncProfileOnLogin, fetchProfileFromCloud } from "@/lib/profileSync";
import { clearAllLocalAccountData } from "@/lib/accountDeletion";

const AUTH_CACHE_KEY = "sk_auth_test_user";
// 自有登录态兜底存储 key：Capacitor 下 Supabase 默认存储在 app 重启后恢复不可靠，
// 这里额外存一份完整 session，启动时若 Supabase 默认恢复为空则用它兜底恢复。
const PERSIST_SESSION_KEY = "sk_auth_session";

interface AuthResult {
  ok: boolean;
  warning?: string;
  error?: string;
  alreadySent?: boolean; // 服务端已有有效验证码（软成功）：前端应显示输入框而非报错
  isNewUser?: boolean; // 短信验证后该手机号是否为新注册用户（决定注册后是否强制设密码）
  needsPasswordSetup?: boolean; // 该账号是否需要设置密码（新用户或已注册但未设过密码都为 true）
}

interface SendSmsCodeResponse {
  ok: boolean;
  error?: string;
  alreadySent?: boolean;
}

interface VerifySmsCodeResponse {
  ok?: boolean;
  error?: string;
  access_token?: string;
  refresh_token?: string;
  isNewUser?: boolean;
  needsPasswordSetup?: boolean;
}

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord | null => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as UnknownRecord;
};

const getStringField = (record: UnknownRecord | null, ...keys: string[]): string | undefined => {
  if (!record) return undefined;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
};

const getPayloadErrorMessage = (payload: unknown): string | undefined => {
  const record = asRecord(payload);
  const direct = getStringField(record, "error", "message", "msg", "error_description");
  if (direct) return direct;
  return getStringField(asRecord(record?.error), "message", "description");
};

const getAuthErrorMessage = (error: unknown, fallback: string): string => {
  if (isAuthError(error)) {
    switch (error.code) {
      case "otp_expired":
        return "验证码已过期，请重新获取";
      case "over_request_rate_limit":
      case "over_email_send_rate_limit":
      case "over_sms_send_rate_limit":
        return "操作过于频繁，请稍后重试";
      case "invalid_credentials":
        return "登录凭证无效，请重新登录";
      case "email_not_confirmed":
        return "邮箱尚未验证";
      case "validation_failed":
        return "提交的信息格式不正确";
      default:
        return error.message || fallback;
    }
  }
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error.trim()) return error.trim();
  return getPayloadErrorMessage(error) || fallback;
};

const getFunctionErrorMessage = async (error: unknown, fallback: string): Promise<string> => {
  if (error instanceof FunctionsHttpError) {
    const response = error.context;
    if (response instanceof Response) {
      try {
        const payload: unknown = await response.clone().json();
        const message = getPayloadErrorMessage(payload);
        if (message) return message;
      } catch (parseError: unknown) {
        console.warn("[auth] 无法解析 Edge Function 错误响应", parseError);
      }
      if (response.status === 429) return "操作过于频繁，请稍后重试";
      return `${fallback}（服务返回 ${response.status}）`;
    }
  }
  if (error instanceof FunctionsRelayError) return "登录服务暂时不可用，请稍后重试";
  if (error instanceof FunctionsFetchError) return "无法连接登录服务，请检查网络后重试";
  return getAuthErrorMessage(error, fallback);
};

// 微信用户首次登录：用 user_metadata 的昵称/头像建一条云端 profiles（user_id = auth.uid()）
const ensureNonPhoneProfile = async (user: User) => {
  try {
    const meta = asRecord(user.user_metadata);
    const emailName = user.email?.split("@")[0];
    const name = getStringField(meta, "name", "nickname") || emailName || "微信用户";
    const avatarUrl = getStringField(meta, "avatar_url", "headimgurl") || "";
    const { error } = await sb.from("profiles").upsert(
      { user_id: user.id, name, avatar_url: avatarUrl },
      { onConflict: "user_id", ignoreDuplicates: true },
    );
    if (error) console.warn("[wechat] 资料同步失败:", error.message);
  } catch (error: unknown) {
    console.warn("[wechat] 资料同步异常:", getAuthErrorMessage(error, "未知错误"), error);
  }
};

interface AuthState {
  user: User | null;
  session: Session | null;
  loading: boolean;
  phone: string | null; // 最后一次登录的手机号（无 User 对象时用）
}

interface AuthContextValue extends AuthState {
  login: (phone: string) => Promise<AuthResult>;
  verify: (phone: string, code: string, rememberAccount?: boolean) => Promise<AuthResult>;
  loginWithPassword: (phone: string, password: string) => Promise<AuthResult>;
  setPassword: (newPassword: string, oldPassword?: string) => Promise<AuthResult>;
  sendEmailCode: (email: string) => Promise<AuthResult>;
  verifyEmailCode: (email: string, code: string) => Promise<AuthResult>;
  loginWithWechat: () => Promise<AuthResult>;
  logout: () => Promise<void>;
  // 注销账号：删除云端账号与全部数据，并清空本机数据
  deleteAccount: () => Promise<AuthResult>;
  refresh: () => Promise<void>;
  // 读取本机持久化的登录态摘要（用于登录页「一键登录」入口）：返回是否有效 + 手机号
  getRememberedSession: () => Promise<{ valid: boolean; phone: string | null }>;
  // 用本机持久化的登录态直接恢复登录（一键登录），不重新发短信
  quickLogin: () => Promise<AuthResult>;
}

const AuthCtx = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    session: null,
    loading: true,
    phone: null,
  });

  // 统一处理登录态：手机号用户用手机号做 profile key，微信用户用 auth.uid()（UUID）
  const applySession = useCallback((session: Session | null) => {
    const u = session?.user ?? null;
    const digits = u?.phone?.replace(/\D/g, "") || "";
    const chinesePhone = /^(?:86)?(1\d{10})$/.exec(digits)?.[1];
    const key = chinesePhone ? `86${chinesePhone}` : u?.phone || u?.id || null;
    if (chinesePhone && key) {
      migrateAccountScope([chinesePhone, `+86${chinesePhone}`, `86${chinesePhone}`], key);
    }
    setState({
      user: u,
      session,
      loading: false,
      phone: u?.phone ?? null,
    });
    setActiveProfileId(key || "default");
    if (key) {
      if (!u?.phone && u) {
        void ensureNonPhoneProfile(u).catch((error: unknown) => {
          console.warn("[auth] 非手机号用户资料初始化失败", error);
        });
      }
      void syncProfileOnLogin(key).catch((error: unknown) => {
        console.warn("[auth] 登录后资料同步失败", error);
      });
    }
    // 同步兜底持久化：有登录态就存一份完整 session，无登录态（登出）就清掉
    if (session) {
      // 叠加「一键登录」专属有效期（90 天），与 Supabase 访问令牌(~1h)解耦：
      // 一键登录按钮是否显示、能否免验证码恢复，都以此为准，而非短期 access_token 过期时间。
      const persisted = {
        ...session,
        oneClickExpireAt: Math.floor(Date.now() / 1000) + 90 * 24 * 3600,
      };
      void setSessionItem(PERSIST_SESSION_KEY, JSON.stringify(persisted));
    } else {
      void removeSessionItem(PERSIST_SESSION_KEY);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const { data, error } = await sb.auth.getSession();
      let session = data?.session ?? null;
      if (!session) {
        // 兜底恢复：Supabase 默认存储在 Capacitor 下重启后可能读不到，用自有 key 救回登录态
        const raw = await getSessionItem(PERSIST_SESSION_KEY);
        if (raw) {
          try {
            const saved = JSON.parse(raw) as Session & { expires_at?: number; oneClickExpireAt?: number };
            const nowSec = Math.floor(Date.now() / 1000);
            const exp = saved.oneClickExpireAt ?? saved.expires_at ?? 0;
            if (exp === 0 || exp > nowSec) {
              const { error: setErr } = await sb.auth.setSession({
                access_token: saved.access_token,
                refresh_token: saved.refresh_token,
              });
              if (!setErr) {
                const r2 = await sb.auth.getSession();
                session = r2.data.session ?? saved;
                console.log("[auth] 已从本地兜底恢复登录态");
              } else {
                console.warn("[auth] 兜底恢复失败", setErr);
              }
            } else {
              console.log("[auth] 本地登录态已过期，需重新登录");
              await removeSessionItem(PERSIST_SESSION_KEY);
            }
          } catch (parseError: unknown) {
            console.warn("[auth] 解析本地登录态失败", parseError);
          }
        }
      }
      if (error) {
        console.warn("[auth] 会话恢复失败", error);
        applySession(null);
        return;
      }
      applySession(session);
    } catch (error: unknown) {
      console.warn("[auth] 会话恢复异常", getAuthErrorMessage(error, "未知错误"), error);
      setState((previous) => ({ ...previous, loading: false }));
    }
  }, [applySession]);

  // 自签 token 的 refresh_token 是三段式 JWT（base64），Supabase 刷新必失败；
  // 真实密码会话的 refresh_token 是不透明的服务端串，可安全手动刷新。
  const isSelfSignedRefresh = (token?: string): boolean =>
    !!token && token.split(".").length === 3;

  useEffect(() => {
    void refresh();

    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      if (_event === "SIGNED_OUT") {
        // 非主动登出（如假 refresh_token 刷新失败触发的 SIGNED_OUT）:
        // 若本地兜底登录态仍有效，则忽略这次登出、用兜底态重建会话，避免被弹回登录页。
        // 真实 logout() 会先清掉 PERSIST_SESSION_KEY，所以不会误恢复。
        void (async () => {
          const raw = await getSessionItem(PERSIST_SESSION_KEY);
          if (raw) {
            try {
              const saved = JSON.parse(raw) as { session?: { access_token: string; refresh_token: string; expires_at?: number; oneClickExpireAt?: number } };
              const exp = saved.session?.oneClickExpireAt ?? saved.session?.expires_at ?? 0;
              const nowSec = Math.floor(Date.now() / 1000);
              if (saved.session && (exp === 0 || exp > nowSec)) {
                console.warn("[auth] 忽略非主动 SIGNED_OUT，用本地兜底态恢复登录");
                void sb.auth.setSession({
                  access_token: saved.session.access_token,
                  refresh_token: saved.session.refresh_token,
                });
                return;
              }
            } catch { /* ignore */ }
          }
          applySession(session);
        })();
        return;
      }
      applySession(session);
    });
    return () => sub.subscription.unsubscribe();
  }, [refresh, applySession]);

  // 真实密码会话（autoRefreshToken 已关闭）手动定时刷新，保持长期登录。
  // 自签 token（SMS 登录）的 refresh_token 是假 JWT，跳过刷新，靠 90 天有效期。
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const { data } = await sb.auth.getSession();
        const rt = data.session?.refresh_token;
        if (!rt || isSelfSignedRefresh(rt)) return; // 自签 token 不刷新
        const { error } = await sb.auth.refreshSession();
        if (error) console.warn("[auth] 手动刷新失败", error);
        else console.log("[auth] 密码会话已手动刷新");
      } catch (error: unknown) {
        console.warn("[auth] 手动刷新异常", error);
      }
    }, 50 * 60 * 1000); // 每 50 分钟
    return () => clearInterval(timer);
  }, []);

  // 读取本机持久化的登录态摘要：是否仍在有效期内 + 手机号（用于登录页「一键登录」入口）。
  const getRememberedSession = useCallback(async (): Promise<{ valid: boolean; phone: string | null }> => {
    try {
      const raw = await getSessionItem(PERSIST_SESSION_KEY);
      if (!raw) return { valid: false, phone: null };
      const saved = JSON.parse(raw) as Session & { expires_at?: number; oneClickExpireAt?: number };
      const nowSec = Math.floor(Date.now() / 1000);
      // 优先用 90 天的一键登录有效期；旧数据无该字段时回退到 access_token 过期时间
      const exp = saved.oneClickExpireAt ?? saved.expires_at ?? 0;
      const phone = (saved.user?.phone as string | undefined) ?? null;
      if (exp !== 0 && exp <= nowSec) return { valid: false, phone: null };
      return { valid: true, phone };
    } catch {
      return { valid: false, phone: null };
    }
  }, []);

  // 一键登录：用本机持久化的登录态直接恢复登录，无需重新发短信验证码。
  const quickLogin = useCallback(async (): Promise<AuthResult> => {
    try {
      const raw = await getSessionItem(PERSIST_SESSION_KEY);
      if (!raw) return { ok: false, error: "没有可恢复的登录态，请重新获取验证码" };
      const saved = JSON.parse(raw) as Session & { expires_at?: number; oneClickExpireAt?: number };
      const nowSec = Math.floor(Date.now() / 1000);
      const exp = saved.oneClickExpireAt ?? saved.expires_at ?? 0;
      if (exp !== 0 && exp <= nowSec) {
        await removeSessionItem(PERSIST_SESSION_KEY);
        return { ok: false, error: "登录态已过期，请重新获取验证码" };
      }
      const { error: setErr } = await sb.auth.setSession({
        access_token: saved.access_token,
        refresh_token: saved.refresh_token,
      });
      if (setErr) return { ok: false, error: getAuthErrorMessage(setErr, "一键登录失败") };
      try {
        const { error } = await sb.auth.getUser();
        if (error && (error.status === 401 || error.status === 403)) {
          await removeSessionItem(PERSIST_SESSION_KEY);
          await sb.auth.signOut({ scope: "local" });
          applySession(null);
          return { ok: false, error: "登录态已失效，请重新登录" };
        }
      } catch (refreshErr: unknown) {
        console.warn("[auth] 一键登录后刷新用户信息失败", refreshErr);
      }
      const { data } = await sb.auth.getSession();
      applySession(data.session);
      const u = data.session?.user;
      const needsPasswordSetup =
        !!u?.phone && u?.app_metadata?.password_set !== true;
      return { ok: true, needsPasswordSetup };
    } catch (error: unknown) {
      return { ok: false, error: getAuthErrorMessage(error, "一键登录失败") };
    }
  }, [applySession]);

  // 发送验证码（走自建阿里云短信通道，不经 Supabase 原生 OTP）
  const login = async (phone: string): Promise<AuthResult> => {
    try {
      const full = phone.startsWith("+") ? phone : `+86${phone}`;
      const { data, error } = await sb.functions.invoke<SendSmsCodeResponse>("send-sms-code", {
        body: { phone: full },
      });
      if (error) return { ok: false, error: await getFunctionErrorMessage(error, "验证码发送失败") };
      if (!data?.ok) return { ok: false, error: data?.error || "发送失败" };
      setState((prev) => ({ ...prev, phone: full }));
      return { ok: true, alreadySent: data?.alreadySent === true };
    } catch (error: unknown) {
      return { ok: false, error: await getFunctionErrorMessage(error, "验证码发送失败") };
    }
  };

  // 验证（走自建阿里云短信通道：用 code 换取 Supabase 登录态）
  const verify = async (phone: string, code: string, rememberAccount = false): Promise<AuthResult> => {
    try {
      const full = phone.startsWith("+") ? phone : `+86${phone}`;
      const { data, error } = await sb.functions.invoke<VerifySmsCodeResponse>("verify-sms-code", {
        body: { phone: full, code },
      });
      if (error) return { ok: false, error: await getFunctionErrorMessage(error, "验证码验证失败") };
      if (data?.error) return { ok: false, error: data.error };
      if (!data?.access_token || !data.refresh_token) {
        return { ok: false, error: "登录凭证不完整，请重新获取验证码" };
      }

      const { error: setErr } = await sb.auth.setSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
      });
      if (setErr) return { ok: false, error: getAuthErrorMessage(setErr, "登录态建立失败") };

      // 记录本地账号；登录态同步交给 onAuthStateChange → applySession
      if (rememberAccount) {
        // 同时把云端头像拉回本地，登录页记住账号时可显示头像
        let avatarUrl = "";
        try {
          const { data: { user } } = await sb.auth.getUser();
          if (user) {
            const cloud = await fetchProfileFromCloud(user.id);
            avatarUrl = cloud?.avatarUrl || "";
          }
        } catch (e) {
          console.warn("[auth] 登录后读取头像失败", e);
        }
        saveAccount(full, avatarUrl);
      } else {
        removeAccount(full);
      }
      await refresh();
      return { ok: true, isNewUser: data.isNewUser === true, needsPasswordSetup: data.needsPasswordSetup === true };
    } catch (error: unknown) {
      return { ok: false, error: await getFunctionErrorMessage(error, "验证码验证失败") };
    }
  };

  // 手机号 + 密码登录（标准 Supabase Auth，需项目已启用 Phone Auth）
  const loginWithPassword = async (phone: string, password: string): Promise<AuthResult> => {
    try {
      const full = phone.startsWith("+") ? phone : `+86${phone}`;
      const { data, error } = await sb.auth.signInWithPassword({ phone: full, password });
      if (error) {
        // 密码错误：Supabase 返回 invalid_credentials，按市面 App 习惯直接提示「密码错误」，
        // 不再笼统说「登录凭证无效」。
        if (isAuthError(error) && error.code === "invalid_credentials") {
          return { ok: false, error: "密码错误，请重新输入" };
        }
        return { ok: false, error: getAuthErrorMessage(error, "手机号或密码错误") };
      }
      // 密码登录默认记住账号，并同步头像
      let avatarUrl = "";
      try {
        const { data: { user } } = await sb.auth.getUser();
        if (user) {
          const cloud = await fetchProfileFromCloud(user.id);
          avatarUrl = cloud?.avatarUrl || "";
        }
      } catch (e) {
        console.warn("[auth] 密码登录后读取头像失败", e);
      }
      saveAccount(full, avatarUrl);
      // onAuthStateChange 会自动 applySession，无需手动 setSession
      void data;
      return { ok: true };
    } catch (error: unknown) {
      return { ok: false, error: getAuthErrorMessage(error, "手机号或密码错误") };
    }
  };

  // 设置/修改密码（已登录用户调用 set-password 函数，服务端用 admin 更新）
  const setPassword = async (newPassword: string, oldPassword?: string): Promise<AuthResult> => {
    try {
      const { data, error } = await sb.functions.invoke<{ ok: boolean; error?: string }>("set-password", {
        body: oldPassword ? { password: newPassword, oldPassword } : { password: newPassword },
      });
      if (error) return { ok: false, error: await getFunctionErrorMessage(error, "密码设置失败") };
      if (!data?.ok) return { ok: false, error: data?.error || "密码设置失败" };
      // 服务端已更新 app_metadata.password_set，立即拉取最新用户元数据并刷新上下文，
      // 避免「强制设密码守卫」再次把用户踢回设密码页。
      try {
        await sb.auth.getUser();
        const { data: sessionData } = await sb.auth.getSession();
        applySession(sessionData.session);
      } catch (refreshErr: unknown) {
        console.warn("[auth] 设密后刷新用户信息失败", refreshErr);
      }
      return { ok: true };
    } catch (error: unknown) {
      return { ok: false, error: await getFunctionErrorMessage(error, "密码设置失败") };
    }
  };

  const sendEmailCode = async (email: string): Promise<AuthResult> => {
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const { error } = await sb.auth.signInWithOtp({
        email: normalizedEmail,
        options: { shouldCreateUser: true },
      });
      if (error) return { ok: false, error: getAuthErrorMessage(error, "邮箱验证码发送失败") };
      return { ok: true };
    } catch (error: unknown) {
      return { ok: false, error: getAuthErrorMessage(error, "邮箱验证码发送失败") };
    }
  };

  const verifyEmailCode = async (email: string, code: string): Promise<AuthResult> => {
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const { error } = await sb.auth.verifyOtp({
        email: normalizedEmail,
        token: code.trim(),
        type: "email",
      });
      if (error) return { ok: false, error: getAuthErrorMessage(error, "邮箱验证码验证失败") };
      await refresh();
      return { ok: true };
    } catch (error: unknown) {
      return { ok: false, error: getAuthErrorMessage(error, "邮箱验证码验证失败") };
    }
  };

  // 微信登录（OAuth 跳转到微信扫码页，回调后由 detectSessionInUrl 自动建立会话）
  const loginWithWechat = async (): Promise<AuthResult> => {
    return { ok: false, error: "微信登录接入中，请使用手机号登录" };
  };

  const logout = async () => {
    try {
      localStorage.removeItem(AUTH_CACHE_KEY);
      await removeSessionItem(PERSIST_SESSION_KEY);
    } catch (error: unknown) {
      console.warn("[auth] 清理本地登录缓存失败", error);
    }
    setActiveProfileId('default'); // Reset to default profile when logged out
    try {
      const { error } = await sb.auth.signOut({ scope: "local" });
      if (error) console.warn("[auth] 服务端退出失败，已继续清理本地登录态", error);
    } catch (error: unknown) {
      console.warn("[auth] 服务端退出异常，已继续清理本地登录态", getAuthErrorMessage(error, "未知错误"), error);
    }
    setState({
      user: null,
      session: null,
      loading: false,
      phone: null,
    });
  };

  // 注销账号：先删除云端账号与数据（需有效登录态），成功后清空本机全部数据。
  const deleteAccount = async (): Promise<AuthResult> => {
    let serverWarning: string | undefined;
    try {
      const { data, error } = await sb.functions.invoke<{ ok: boolean; error?: string; warning?: string }>("delete-account", {
        body: {},
      });
      if (error) return { ok: false, error: await getFunctionErrorMessage(error, "账号注销失败") };
      if (!data?.ok) return { ok: false, error: data?.error || "账号注销失败" };
      serverWarning = data.warning;
    } catch (error: unknown) {
      return { ok: false, error: await getFunctionErrorMessage(error, "账号注销失败") };
    }

    // 云端删除成功 → 清空本机业务数据、登录态，回到未登录状态。
    setActiveProfileId("default");
    const localCleared = await clearAllLocalAccountData();
    try {
      await sb.auth.signOut({ scope: "local" });
    } catch (signOutErr: unknown) {
      console.warn("[auth] 注销后 signOut 异常（本地已清）", getAuthErrorMessage(signOutErr, "未知错误"));
    }
    setState({ user: null, session: null, loading: false, phone: null });
    return {
      ok: true,
      warning: localCleared ? serverWarning : "账号已注销，部分本机缓存未能清理，请在手机系统设置中清除本应用的数据。",
    };
  };

  return (
    <AuthCtx.Provider value={{ ...state, login, verify, loginWithPassword, setPassword, sendEmailCode, verifyEmailCode, loginWithWechat, logout, deleteAccount, refresh, getRememberedSession, quickLogin }}>
      {children}
    </AuthCtx.Provider>
  );
}

// Provider 与对应 Hook 刻意放在同一模块，保持现有公共导入路径不变。
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth must be within AuthProvider");
  return ctx;
}
