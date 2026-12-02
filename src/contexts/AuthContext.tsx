import { cachedStandardSession } from "@/lib/cachedSession";
import { queueSessionRevocation,flushPendingRevocations } from "@/lib/sessionRevocation";
import { createContext, useContext, useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
  isAuthError,
  type Session,
  type User,
} from "@supabase/supabase-js";
import { sb, removeAccount, saveAccount, AUTH_STORAGE_KEY } from "@/lib/supabase";
import { safeSetItem } from "@/lib/storageGuard";
import { getSessionItem, removeSessionItem } from "@/lib/sessionStorage";
import { setActiveProfileId, migrateAccountScope, setSessionScope } from "@/lib/store";
import { syncProfileOnLogin, fetchProfileFromCloud } from "@/lib/profileSync";
import { clearAllLocalAccountData } from "@/lib/accountDeletion";

const EXPLICIT_LOGOUT_KEY="sk_auth_logged_out";
const AUTH_CACHE_KEY = "sk_auth_test_user";
// Legacy fallback key is migrated once; the SDK now owns native persistence and rotation.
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
  logout: () => Promise<{ warning?: string }>;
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

  const authEpoch=useRef(0);

  // 统一处理登录态：手机号用户用手机号做 profile key，微信用户用 auth.uid()（UUID）
  const applySession = useCallback((session: Session | null) => {
    const u = session?.user ?? null;
    const digits = u?.phone?.replace(/\D/g, "") || "";
    const chinesePhone = /^(?:86)?(1\d{10})$/.exec(digits)?.[1];
    const key = chinesePhone ? `86${chinesePhone}` : u?.phone || u?.id || null;
    setSessionScope(key||"default");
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
  }, []);

  const refresh = useCallback(async () => {
    const epoch=authEpoch.current;
    let offline:Session|null=null;
    try {
      await flushPendingRevocations();
      if(epoch!==authEpoch.current)return;
      if(localStorage.getItem(EXPLICIT_LOGOUT_KEY)==="true"){
        await removeSessionItem(AUTH_STORAGE_KEY);await removeSessionItem(PERSIST_SESSION_KEY);applySession(null);return;
      }
      offline=cachedStandardSession(await getSessionItem(AUTH_STORAGE_KEY));
      if(epoch!==authEpoch.current)return;
      if(!navigator.onLine){applySession(offline);return;}
      const { data: restoredData, error: restoreError } = await sb.auth.getSession();
      let session=restoredData.session;
      if(epoch!==authEpoch.current)return;
      if(restoreError){
        if(restoreError.name==="AuthRetryableFetchError" || (restoreError.status||0)>=500)applySession(offline);
        else applySession(null);
        return;
      }
      // One-time migration of old native fallback. Never resurrect a fake refresh
      // token or a revoked session after SIGNED_OUT.
      if (!session) {
        const raw = await getSessionItem(PERSIST_SESSION_KEY);
        if (raw) {
          try {
            const saved = JSON.parse(raw) as Session;
            if (saved.refresh_token && !saved.refresh_token.includes(".")) {
              const restored = await sb.auth.setSession(saved);
              session = restored.data.session;
            }
          } catch { /* Keep business data; only invalid authentication is discarded. */ }
        }
      }
      await removeSessionItem(PERSIST_SESSION_KEY);
      if(epoch!==authEpoch.current)return;
      if (session?.refresh_token.includes(".")) {
        await sb.auth.signOut({ scope: "local" });
        session = null;
      }
      if (session) {
        const { data: active, error } = await sb.rpc("is_current_session_active");
        if(epoch!==authEpoch.current)return;
        if (!error && active === false) {
          await sb.auth.signOut({ scope: "local" });
          session = null;
        }
        // Offline reads keep the cached standard session; the server still
        // enforces access and revocation when connectivity returns.
      }
      if(epoch===authEpoch.current)applySession(session);
    } catch {
      if(epoch!==authEpoch.current)return;
      applySession(localStorage.getItem(EXPLICIT_LOGOUT_KEY)==="true"?null:offline);
    }
  }, [applySession]);

  useEffect(() => {
    void refresh();
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      if (_event==="INITIAL_SESSION") return;
      if (localStorage.getItem(EXPLICIT_LOGOUT_KEY)==="true" || session?.refresh_token.includes(".")) return;
      authEpoch.current++;
      applySession(session);
      if (_event === "SIGNED_OUT") void removeSessionItem(PERSIST_SESSION_KEY);
    });
    const check = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = setInterval(check, 60000);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      sub.subscription.unsubscribe(); clearInterval(timer);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [refresh, applySession]);

  const getRememberedSession = useCallback(async () => {
    try {
      if(localStorage.getItem(EXPLICIT_LOGOUT_KEY)==="true")return {valid:false,phone:null};
      const { data: { session } } = await sb.auth.getSession();
      return { valid: !!session && !session.refresh_token.includes("."), phone: session?.user.phone || null };
    } catch { return { valid: false, phone: null }; }
  }, []);

  const quickLogin = useCallback(async (): Promise<AuthResult> => {
    if(localStorage.getItem(EXPLICIT_LOGOUT_KEY)==="true")return {ok:false,error:"请重新登录"};
    await refresh();
    const { data: { session } } = await sb.auth.getSession();
    if (!session || session.refresh_token.includes(".")) return { ok:false,error:"登录已失效，请重新登录" };
    const { data: active, error } = await sb.rpc("is_current_session_active");
    if (error) return { ok:false,error:"无法验证登录状态，请检查网络后重试" };
    if (!active) {
      await sb.auth.signOut({ scope:"local" }); applySession(null);
      return { ok:false,error:"登录已失效，请重新登录" };
    }
    return { ok:true,needsPasswordSetup:!!session.user.phone && session.user.app_metadata?.password_set!==true };
  }, [refresh,applySession]);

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
    authEpoch.current++;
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

      localStorage.removeItem(EXPLICIT_LOGOUT_KEY);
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
    authEpoch.current++;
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
      localStorage.removeItem(EXPLICIT_LOGOUT_KEY);
      applySession(data.session);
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
      const { data, error } = await sb.functions.invoke<{ ok: boolean; error?: string; access_token?: string; refresh_token?: string; requiresLogin?: boolean }>("set-password", {
        body: oldPassword ? { password: newPassword, oldPassword } : { password: newPassword },
      });
      if (error) return { ok: false, error: await getFunctionErrorMessage(error, "密码设置失败") };
      if (!data?.ok) return { ok: false, error: data?.error || "密码设置失败" };
      if (data.access_token && data.refresh_token) {
        const { error: sessionError } = await sb.auth.setSession({access_token:data.access_token,refresh_token:data.refresh_token});
        if (sessionError) return {ok:false,error:"密码已修改，请重新登录"};
      } else if (data.requiresLogin) {
        await removeSessionItem(PERSIST_SESSION_KEY);
        await sb.auth.signOut({scope:"local"});
      }
      await refresh();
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
    authEpoch.current++;
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const { error } = await sb.auth.verifyOtp({
        email: normalizedEmail,
        token: code.trim(),
        type: "email",
      });
      if (error) return { ok: false, error: getAuthErrorMessage(error, "邮箱验证码验证失败") };
      localStorage.removeItem(EXPLICIT_LOGOUT_KEY);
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

  const logout = async (): Promise<{warning?:string}> => {
    authEpoch.current++;
    let warning:string|undefined;
    setState(previous=>({...previous,loading:true}));
    localStorage.setItem(EXPLICIT_LOGOUT_KEY,"true");
    try {
      if(state.session && !await queueSessionRevocation(state.session)) warning="已退出本机，联网后将自动撤销这台设备的旧凭证";
    } catch { warning="已退出本机；网络恢复后，请重新登录并点击“退出其他设备登录”核验旧会话"; }
    await removeSessionItem(AUTH_STORAGE_KEY);
    await removeSessionItem(PERSIST_SESSION_KEY);
    localStorage.removeItem(AUTH_CACHE_KEY);
    applySession(null);
    return {warning};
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
