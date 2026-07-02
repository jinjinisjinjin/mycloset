import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { sb, AUTH_TEST_MODE, TEST_VERIFICATION_CODE, saveAccount } from "@/lib/supabase";
import { safeSetItem } from "@/lib/storageGuard";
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
  verify: (phone: string, code: string) => Promise<{ ok: boolean; error?: string }>;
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

  const refresh = useCallback(() => {
    // Test mode: restore from localStorage cache
    if (AUTH_TEST_MODE) {
      try {
        const cached = localStorage.getItem(AUTH_CACHE_KEY);
        if (cached) {
          const { phone } = JSON.parse(cached);
          const mockUser = { id: `test-${phone}`, phone } as User;
          const mockSession = { user: mockUser } as Session;
          setState({ user: mockUser, session: mockSession, loading: false, phone });
          setActiveProfileId(phone);
          return;
        }
      } catch { /* ignore */ }
      setState({ user: null, session: null, loading: false, phone: null });
      return;
    }

    sb.auth.getSession().then(({ data }) => {
      setState({
        user: data.session?.user ?? null,
        session: data.session ?? null,
        loading: false,
        phone: data.session?.user?.phone ?? null,
      });
      if (data.session?.user?.phone) {
        const phone = data.session.user.phone;
        setActiveProfileId(phone);
        syncProfileOnLogin(phone).catch(() => {});
      }
    });
  }, []);

  useEffect(() => {
    refresh();
    if (AUTH_TEST_MODE) return; // No Supabase auth listener in test mode
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      setState({
        user: session?.user ?? null,
        session: session ?? null,
        loading: false,
        phone: session?.user?.phone ?? null,
      });
    });
    return () => sub.subscription.unsubscribe();
  }, [refresh]);

  // 发送验证码
  const login = async (phone: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      if (AUTH_TEST_MODE) {
        // 测试模式：跳过短信发送，直接存 phone 占位
        setState((prev) => ({ ...prev, phone }));
        console.log(`[TEST] 验证码已固定为: ${TEST_VERIFICATION_CODE}，手机号: ${phone}`);
        return { ok: true };
      }

      const { error } = await sb.auth.signInWithOtp({
        phone,
        options: { shouldCreateUser: true },
      });
      if (error) return { ok: false, error: error.message };
      setState((prev) => ({ ...prev, phone }));
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e.message || "发送失败" };
    }
  };

  // 验证
  const verify = async (phone: string, code: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      if (AUTH_TEST_MODE) {
        if (code !== TEST_VERIFICATION_CODE) {
          return { ok: false, error: "验证码错误，请重新输入" };
        }
        // 测试模式：纯本地模拟，不调 Supabase API（避免 Phone Auth 未开启的 400 错误）
        const mockUser = { id: `test-${phone}`, phone } as User;
        const mockSession = { user: mockUser } as Session;
        // Persist test session so page refresh doesn't log out
        safeSetItem(AUTH_CACHE_KEY, JSON.stringify({ phone }));
        setState({
          user: mockUser,
          session: mockSession,
          loading: false,
          phone,
        });
        saveAccount(phone);
        setActiveProfileId(phone);
        syncProfileOnLogin(phone).catch(() => {});
        return { ok: true };
      }

      const { data, error } = await sb.auth.verifyOtp({
        phone,
        token: code,
        type: "sms",
      });
      if (error) return { ok: false, error: error.message };

      setState({
        user: data.user ?? null,
        session: data.session ?? null,
        loading: false,
        phone: data.user?.phone ?? phone,
      });
      const realPhone = data.user?.phone ?? phone;
      saveAccount(realPhone);
      setActiveProfileId(realPhone);
      syncProfileOnLogin(realPhone).catch(() => {});
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e.message || "验证失败" };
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
    <AuthCtx.Provider value={{ ...state, login, verify, logout, refresh }}>
      {children}
    </AuthCtx.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth must be within AuthProvider");
  return ctx;
}
