import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from "react";
import { User, Session } from "@supabase/supabase-js";
import { sb, saveAccount } from "@/lib/supabase";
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
