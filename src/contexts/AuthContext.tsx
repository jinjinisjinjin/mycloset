import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { sb, removeAccount, saveAccount } from "@/lib/supabase";
import { setActiveProfileId } from "@/lib/store";
import { syncProfileOnLogin } from "@/lib/profileSync";

const AUTH_CACHE_KEY = "sk_auth_test_user";

interface AuthState {
  user: User | null;
  session: Session | null;
  loading: boolean;
  phone: string | null; // 最后一次登录的手机号（无 User 对象时用）
}

interface AuthContextValue extends AuthState {
  login: (phone: string) => Promise<{ ok: boolean; error?: string }>;
  verify: (phone: string, code: string, rememberAccount?: boolean) => Promise<{ ok: boolean; error?: string }>;
  sendEmailCode: (email: string) => Promise<{ ok: boolean; error?: string }>;
  verifyEmailCode: (email: string, code: string) => Promise<{ ok: boolean; error?: string }>;
  loginWithWechat: () => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  refresh: () => void;
}

const AuthCtx = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    session: null,
    loading: true,
    phone: null,
  });

  // 微信用户首次登录：用 user_metadata 的昵称/头像建一条云端 profiles（user_id = auth.uid()）
  async function ensureNonPhoneProfile(user: User) {
    try {
      const meta = (user.user_metadata || {}) as Record<string, any>;
      const emailName = user.email?.split("@")[0];
      const name = meta.name || meta.nickname || emailName || "微信用户";
      const avatarUrl = meta.avatar_url || meta.headimgurl || "";
      const { error } = await sb.from("profiles").upsert(
        { user_id: user.id, name, avatar_url: avatarUrl },
        { onConflict: "user_id" },
      );
      if (error) console.warn("[wechat] 资料同步失败:", error.message);
    } catch (e: any) {
      console.warn("[wechat] 资料同步异常:", e?.message || e);
    }
  }

  // 统一处理登录态：手机号用户用手机号做 profile key，微信用户用 auth.uid()（UUID）
  const applySession = useCallback((session: Session | null) => {
    const u = session?.user ?? null;
    const key = u?.phone ?? u?.id ?? null;
    setState({
      user: u,
      session,
      loading: false,
      phone: u?.phone ?? null,
    });
    if (key) {
      setActiveProfileId(key);
      if (!u?.phone && u) ensureNonPhoneProfile(u).catch(() => {});
      syncProfileOnLogin(key).catch(() => {});
    }
  }, []);

  const refresh = useCallback(() => {
    sb.auth.getSession().then(({ data }) => applySession(data.session ?? null));
  }, [applySession]);

  useEffect(() => {
    refresh();
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      applySession(session);
    });
    return () => sub.subscription.unsubscribe();
  }, [refresh, applySession]);

  // 发送验证码（走自建阿里云短信通道，不经 Supabase 原生 OTP）
  const login = async (phone: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      const full = phone.startsWith("+") ? phone : `+86${phone}`;
      const { data, error } = await sb.functions.invoke("send-sms-code", {
        body: { phone: full },
      });
      if (error) return { ok: false, error: error.message };
      if (!data?.ok) return { ok: false, error: data?.error || "发送失败" };
      setState((prev) => ({ ...prev, phone: full }));
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e.message || "发送失败" };
    }
  };

  // 验证（走自建阿里云短信通道：用 code 换取 Supabase 登录态）
  const verify = async (phone: string, code: string, rememberAccount = false): Promise<{ ok: boolean; error?: string }> => {
    try {
      const full = phone.startsWith("+") ? phone : `+86${phone}`;
      const { data, error } = await sb.functions.invoke("verify-sms-code", {
        body: { phone: full, code },
      });
      if (error) return { ok: false, error: error.message };
      if (!data?.access_token) return { ok: false, error: data?.error || "验证失败" };

      const { error: setErr } = await sb.auth.setSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
      });
      if (setErr) return { ok: false, error: setErr.message };

      // 记录本地账号；登录态同步交给 onAuthStateChange → applySession
      if (rememberAccount) saveAccount(full);
      else removeAccount(full);
      await refresh();
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e.message || "验证失败" };
    }
  };

  const sendEmailCode = async (email: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const { error } = await sb.auth.signInWithOtp({
        email: normalizedEmail,
        options: { shouldCreateUser: true },
      });
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e.message || "邮箱验证码发送失败" };
    }
  };

  const verifyEmailCode = async (email: string, code: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const { error } = await sb.auth.verifyOtp({
        email: normalizedEmail,
        token: code.trim(),
        type: "email",
      });
      if (error) return { ok: false, error: error.message };
      await refresh();
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e.message || "邮箱验证码验证失败" };
    }
  };

  // 微信登录（OAuth 跳转到微信扫码页，回调后由 detectSessionInUrl 自动建立会话）
  const loginWithWechat = async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const { error } = await sb.auth.signInWithOAuth({
        // supabase-js 该版本的 Provider 类型未列 "wechat"，但运行时后台配好即可用
        provider: "wechat" as any,
        options: { redirectTo: `${window.location.origin}/profile` },
      });
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e.message || "微信登录失败" };
    }
  };

  const logout = async () => {
    try { localStorage.removeItem(AUTH_CACHE_KEY); } catch { /* ignore */ }
    setActiveProfileId('default'); // Reset to default profile when logged out
    await sb.auth.signOut();
    setState({
      user: null,
      session: null,
      loading: false,
      phone: null,
    });
  };

  return (
    <AuthCtx.Provider value={{ ...state, login, verify, sendEmailCode, verifyEmailCode, loginWithWechat, logout, refresh }}>
      {children}
    </AuthCtx.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth must be within AuthProvider");
  return ctx;
}
