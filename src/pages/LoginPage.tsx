import { useState, useEffect, useRef } from "react";
import { ChevronLeft, X, ChevronDown, User, Plus } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { maskPhone, loadSavedAccounts, removeAccount, type SavedAccount } from "@/lib/supabase";
import { toast } from "@/hooks/use-toast";
import WechatIcon from "@/components/WechatIcon";

// 邮箱登录暂不对用户开放；保留实现，后续配置正式 SMTP 后可快速恢复。
const EMAIL_LOGIN_ENABLED = false;

interface LoginPageProps {
  agreementAccepted?: boolean;
  onBack?: () => void;
}

export default function LoginPage({ agreementAccepted = false, onBack }: LoginPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, verify, loginWithPassword, setPassword, sendEmailCode, verifyEmailCode, loading, loginWithWechat, getRememberedSession, quickLogin } = useAuth();

  const [authMode, setAuthMode] = useState<"phone" | "email">("phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [codeMode, setCodeMode] = useState<"sms" | "password">("sms"); // 手机号模式下的子标签：验证码 / 密码
  const [pwd, setPwd] = useState(""); // 密码登录输入框
  const [resetPasswordMode, setResetPasswordMode] = useState(false); // 是否处于「忘记密码」流程（验证后跳设密码页）
  const [sendingCode, setSendingCode] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [agreed, setAgreed] = useState(() => agreementAccepted || Boolean((location.state as { agreementAccepted?: boolean } | null)?.agreementAccepted));
  const [rememberAccount, setRememberAccount] = useState(false);
  const [useOtherPhone, setUseOtherPhone] = useState(false);
  const [error, setError] = useState("");
  const [hint, setHint] = useState(""); // 中性提示（非错误），如「已存在有效验证码，请输入」
  const [wechatLoading, setWechatLoading] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const [showAccountDropdown, setShowAccountDropdown] = useState(false);
  // 一键登录（记住账号且登录态仍有效时显示）：remembered 保存本机持久化会话摘要，useOneClick 控制是否展示一键卡
  const [remembered, setRemembered] = useState<{ valid: boolean; phone: string | null }>({ valid: false, phone: null });
  const [useOneClick, setUseOneClick] = useState(false);
  const [quickLogging, setQuickLogging] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (countdown > 0) {
      timerRef.current = setInterval(() => {
        setCountdown((v) => {
          if (v <= 1) {
            if (timerRef.current) clearInterval(timerRef.current);
            return 0;
          }
          return v - 1;
        });
      }, 1000);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [countdown]);

  // Load saved accounts on mount and when returning from login
  useEffect(() => {
    const accounts = loadSavedAccounts();
    setSavedAccounts(accounts);
    if (accounts.length > 0) {
      setPhone(accounts[0].phone.replace(/^\+86/, ""));
      setRememberAccount(true);
    } else {
      setUseOtherPhone(true);
    }
  }, []);

  // 读取本机持久化的登录态：若仍在 90 天有效期内，则展示「一键登录」入口（无需再发短信）
  useEffect(() => {
    let active = true;
    void getRememberedSession().then((r) => {
      if (!active) return;
      setRemembered(r);
      setUseOneClick(r.valid && !resetPasswordMode);
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    if (!showAccountDropdown) return;
    const h = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowAccountDropdown(false);
      }
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [showAccountDropdown]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value.replace(/\D/g, "").slice(0, 11);
    setPhone(v);
    setError("");
    setHint("");
  };

  const handleQuickLogin = (account: SavedAccount) => {
    setPhone(account.phone.replace(/^\+86/, ""));
    setCodeSent(false);
    setCode("");
    setError("");
    setHint("");
    setShowAccountDropdown(false);
    setUseOtherPhone(false);
    setRememberAccount(true);
  };

  const handleOneClickLogin = async () => {
    if (!agreed) {
      setError("请先同意用户协议和隐私政策");
      return;
    }
    setError("");
    setQuickLogging(true);
    const result = await quickLogin();
    setQuickLogging(false);
    if (result.ok) {
      toast({ title: "登录成功" });
      if (result.needsPasswordSetup) {
        navigate("/set-password", { state: { mode: "register" }, replace: true });
      } else {
        navigate("/profile", { replace: true });
      }
    } else {
      // 登录态失效（如已过期）：退回普通登录流程，让用户重新获取验证码
      setError(result.error || "一键登录失败，请重新获取验证码");
      setUseOneClick(false);
    }
  };

  const handleRemoveAccount = (savedPhone: string, e: React.MouseEvent) => {
    e.stopPropagation();
    removeAccount(savedPhone);
    const remaining = loadSavedAccounts();
    setSavedAccounts(remaining);
    if (savedPhone.replace(/^\+86/, "") === phone) {
      if (remaining.length > 0) setPhone(remaining[0].phone.replace(/^\+86/, ""));
      else {
        setPhone("");
        setUseOtherPhone(true);
        setRememberAccount(false);
      }
    }
    setHint("");
  };

  const handleSendCode = async () => {
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    if (authMode === "phone" && !/^1[3-9]\d{9}$/.test(phone)) {
      setError("请输入正确的手机号");
      return;
    }
    if (authMode === "email" && !validEmail) {
      setError("请输入正确的邮箱地址");
      return;
    }
    if (!agreed) {
      setError("请先同意用户协议和隐私政策");
      return;
    }
    setError("");
    setHint("");
    setSendingCode(true);
    const result = authMode === "phone"
      ? await login(phone.startsWith("+") ? phone : `+86${phone}`)
      : await sendEmailCode(email);
    setSendingCode(false);
    if (result.ok) {
      setCodeSent(true);
      setCountdown(60);
      if (result.alreadySent) {
        // 已有有效验证码（15 分钟内）：软成功，显示输入框 + 中性提示，而非红字报错
        setHint("验证码已发送，请输入短信中的 6 位验证码（15 分钟内有效）");
        setError("");
      } else {
        toast({ title: authMode === "phone" ? "验证码已发送，请查收短信" : "验证码已发送，请查收邮箱" });
      }
    } else {
      setError(result.error || "发送失败，请重试");
      setHint("");
    }
  };

  const handleVerify = async () => {
    if (!code) return;
    if (!agreed) {
      setError("请先同意用户协议和隐私政策");
      return;
    }
    setError("");
    setVerifying(true);
    const result = authMode === "phone"
      ? await verify(phone.startsWith("+") ? phone : `+86${phone}`, code, rememberAccount)
      : await verifyEmailCode(email, code);
    setVerifying(false);
    if (result.ok) {
      console.log(`[LoginPage] verify ok, isNewUser=${result.isNewUser} needsPasswordSetup=${result.needsPasswordSetup} resetPasswordMode=${resetPasswordMode}`);
      toast({ title: "登录成功" });
      // 忘记密码流程 → 跳「重设密码」；新注册用户或未设过密码的老用户 → 跳「设置密码」（强制）；否则进主页
      if (resetPasswordMode) {
        navigate("/set-password", { state: { mode: "reset" }, replace: true });
      } else if (result.isNewUser || result.needsPasswordSetup) {
        navigate("/set-password", { state: { mode: "register" }, replace: true });
      } else {
        navigate("/profile", { replace: true });
      }
    } else {
      setError(result.error || "验证码错误，请重新输入");
    }
  };

  const handlePasswordLogin = async () => {
    if (!agreed) {
      setError("请先同意用户协议和隐私政策");
      return;
    }
    if (!identityValid || !pwd) return;
    setError("");
    setVerifying(true);
    const result = await loginWithPassword(phone.startsWith("+") ? phone : `+86${phone}`, pwd);
    setVerifying(false);
    if (result.ok) {
      toast({ title: "登录成功" });
      navigate("/profile", { replace: true });
    } else {
      setError(result.error || "手机号或密码错误");
    }
  };

  const handleForgotPassword = () => {
    // 进入「忘记密码」流程：切回验证码登录，验证成功后跳「重设密码」页
    setResetPasswordMode(true);
    setCodeMode("sms");
    setCodeSent(false);
    setCode("");
    setPwd("");
    setCountdown(0);
    setError("");
    setHint("");
  };

  const handleWechatLogin = async () => {
    if (!agreed) {
      setError("请先同意用户协议和隐私政策");
      return;
    }
    setError("");
    setWechatLoading(true);
    const result = await loginWithWechat();
    setWechatLoading(false);
    // 成功时会跳转到微信授权页，这里不处理导航；失败才提示
    if (!result.ok) {
      setError(result.error || "微信登录失败，请重试");
    }
  };

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const identityValid = authMode === "phone" ? /^1[3-9]\d{9}$/.test(phone) : emailValid;
  const canSubmit = identityValid && code.length === 6;

  // 一键登录卡片：记住账号、登录态仍有效、且处于手机号模式（非「忘记密码」流程）时才展示
  const oneClickVisible = remembered.valid && useOneClick && !resetPasswordMode && authMode === "phone";
  // 普通登录流程：未展示一键卡片时显示（或用户主动选择「使用其他账号」）
  const showNormal = !oneClickVisible;

  const switchMode = (mode: "phone" | "email") => {
    if (mode === authMode) return;
    setAuthMode(mode);
    setCode("");
    setCodeSent(false);
    setCountdown(0);
    setError("");
    setHint("");
    setShowAccountDropdown(false);
  };

  return (
    <div className="app-page app-bottom-space relative px-6 pt-[calc(1.5rem+env(safe-area-inset-top,0px))] bg-[#F7F7F7] flex flex-col">
      {/* Top bar */}
      <div className="flex items-center mb-3">
        <button
          onClick={() => {
            if (resetPasswordMode) {
              // 退出「忘记密码」流程，回到正常登录
              setResetPasswordMode(false);
              setCodeSent(false);
              setCode("");
              setCountdown(0);
              setError("");
              setHint("");
            } else if (onBack) {
              onBack();
            } else {
              navigate("/");
            }
          }}
          className="btn-icon w-10 h-10 rounded-full bg-white flex items-center justify-center text-muted-foreground shadow-sm relative z-10"
          aria-label="返回"
        >
          <ChevronLeft size={18} />
        </button>
        <h1 className="flex-1 text-center text-base font-semibold text-foreground -ml-10 pointer-events-none">{resetPasswordMode ? "找回密码" : "手机号登录"}</h1>
      </div>

      {/* Logo / title */}
      <div className="mb-4 flex flex-col items-center gap-1.5">
        <div className="h-14 w-14 overflow-hidden rounded-2xl bg-white shadow-md">
          <img src="/logo.png" alt="穿什么呀" className="h-full w-full object-cover" />
        </div>
        <p className="text-sm font-semibold text-foreground">穿什么呀</p>
        <p className="text-xs text-muted-foreground">{resetPasswordMode ? "验证手机号身份，重设你的登录密码" : "登录后同步你的专属衣橱"}</p>
      </div>

      {/* Agreement：放在登录卡片上方，确保用户填写时能看到 */}
      <div className="flex items-center gap-2 mb-4 px-1">
        <input
          id="login-agreement"
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="w-4 h-4 accent-primary rounded"
        />
        <span className="text-xs text-muted-foreground">
          <label htmlFor="login-agreement" className="cursor-pointer">我已阅读并同意</label>
          <button onClick={() => navigate("/terms")} className="text-primary mx-0.5">《用户协议》</button>
          和
          <button onClick={() => navigate("/privacy")} className="text-primary mx-0.5">《隐私政策》</button>
        </span>
      </div>

      {/* 一键登录卡片：记住的账号且登录态仍有效时优先展示 */}
      {oneClickVisible && (
        <div className="mb-4 rounded-2xl bg-white shadow-sm px-4 py-4 flex flex-col items-center gap-2.5">
          <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
            <User size={24} className="text-primary" />
          </div>
          <div className="text-center">
            <p className="text-sm font-medium text-foreground">{remembered.phone ? maskPhone(remembered.phone) : "已登录账号"}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">已记住此账号，点击一键登录</p>
          </div>
          <button
            onClick={handleOneClickLogin}
            disabled={quickLogging}
            className={`w-full h-11 rounded-xl text-sm font-medium transition-colors ${
              !quickLogging ? "bg-primary text-white hover:bg-primary/90" : "bg-neutral-200 text-muted-foreground"
            }`}
          >
            {quickLogging ? "登录中..." : "一键登录"}
          </button>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setUseOneClick(false)} className="text-xs text-muted-foreground hover:text-primary">
              使用其他账号
            </button>
            <span className="w-px h-3 bg-neutral-200" />
            <button type="button" onClick={handleForgotPassword} className="text-xs text-muted-foreground hover:text-primary">
              忘记密码？
            </button>
          </div>
        </div>
      )}

      {EMAIL_LOGIN_ENABLED && showNormal && (
        <div className="mb-4 grid grid-cols-2 rounded-xl bg-neutral-200/70 p-1">
          <button type="button" onClick={() => switchMode("phone")} className={`h-9 rounded-lg text-sm font-medium transition ${authMode === "phone" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground"}`}>手机号</button>
          <button type="button" onClick={() => switchMode("email")} className={`h-9 rounded-lg text-sm font-medium transition ${authMode === "email" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground"}`}>邮箱</button>
        </div>
      )}

      {/* 手机号登录统一卡片：标签、输入、按钮、忘记密码全部收进一个白框 */}
      {showNormal && authMode === "phone" && (
        <div className="mb-4 rounded-2xl bg-white shadow-sm overflow-hidden">
          {/* 子标签：验证码 / 密码 */}
          {!codeSent && (
            <div className="m-3 grid grid-cols-2 rounded-xl bg-neutral-100/70 p-1">
              <button
                type="button"
                onClick={() => { setCodeMode("sms"); setPwd(""); setError(""); setHint(""); }}
                className={`h-9 rounded-lg text-sm font-medium transition ${codeMode === "sms" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground"}`}
              >
                验证码登录
              </button>
              <button
                type="button"
                onClick={() => { setCodeMode("password"); setCode(""); setError(""); setHint(""); }}
                className={`h-9 rounded-lg text-sm font-medium transition ${codeMode === "password" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground"}`}
              >
                密码登录
              </button>
            </div>
          )}

          <div className="px-3 pb-3">
            {/* 已保存账号下拉 / 手机号输入 */}
            {savedAccounts.length > 0 && !useOtherPhone && !codeSent && codeMode === "sms" ? (
              <div className="relative mb-3" ref={dropdownRef}>
                <div
                  className="flex items-center rounded-xl bg-neutral-50 px-4 py-3 border border-neutral-100 cursor-pointer"
                  onClick={() => setShowAccountDropdown((v) => !v)}
                >
                  <span className="text-sm text-muted-foreground w-12">+86</span>
                  <input
                    type="tel"
                    value={phone ? `${phone.slice(0, 3)}****${phone.slice(-4)}` : ""}
                    readOnly
                    aria-label="最近登录手机号"
                    className="flex-1 text-sm text-foreground outline-none bg-transparent cursor-pointer pointer-events-none"
                  />
                  {showAccountDropdown ? (
                    <ChevronDown size={16} className="text-muted-foreground rotate-180 transition-transform" />
                  ) : (
                    <ChevronDown size={16} className="text-muted-foreground transition-transform" />
                  )}
                </div>

                {showAccountDropdown && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-lg border border-neutral-100 overflow-hidden z-20 animate-fade-in">
                    {(savedAccounts.filter((a) => a && a.phone)).map((acct) => (
                      <div
                        key={acct.phone}
                        onClick={() => handleQuickLogin(acct)}
                        className="flex items-center gap-3 px-4 py-3 hover:bg-neutral-50 transition-colors group cursor-pointer"
                      >
                        <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                          <User size={14} className="text-primary" />
                        </div>
                        <span className="flex-1 text-left text-sm text-foreground">{maskPhone(acct.phone)}</span>
                        <button
                          onClick={(e) => handleRemoveAccount(acct.phone, e)}
                          className="btn-icon w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:bg-red-50 hover:text-red-400"
                          aria-label={`删除账号 ${maskPhone(acct.phone)}`}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                    <div
                      className="flex items-center gap-3 px-4 py-3 border-t border-neutral-100 hover:bg-neutral-50 transition-colors cursor-pointer"
                      onClick={() => {
                        setShowAccountDropdown(false);
                        setPhone("");
                        setUseOtherPhone(true);
                        setRememberAccount(false);
                      }}
                    >
                      <div className="w-7 h-7 rounded-full bg-neutral-100 flex items-center justify-center shrink-0">
                        <Plus size={16} className="text-muted-foreground" />
                      </div>
                      <span className="text-sm text-muted-foreground">输入其他手机号</span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl bg-neutral-50 border border-neutral-100 overflow-hidden mb-3">
                <div className="flex items-center px-4">
                  <span className="text-sm text-muted-foreground w-12">+86</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={handlePhoneChange}
                    placeholder="请输入手机号"
                    readOnly={codeSent}
                    onClick={() => {
                      if (codeSent) {
                        setCodeSent(false);
                        setCode("");
                        setCountdown(0);
                        setError("");
                        setHint("");
                      }
                    }}
                    className="flex-1 py-3 text-sm text-foreground outline-none bg-transparent"
                    autoFocus
                  />
                  {codeSent && (
                    <button
                      type="button"
                      onClick={() => {
                        setCodeSent(false);
                        setCode("");
                        setCountdown(0);
                        setError("");
                        setHint("");
                      }}
                      className="ml-2 shrink-0 text-xs font-medium text-primary"
                    >
                      修改
                    </button>
                  )}
                </div>
                {codeMode === "password" && !codeSent && (
                  <div className="flex items-center px-4 border-t border-neutral-100">
                    <input
                      type="password"
                      value={pwd}
                      onChange={(e) => setPwd(e.target.value)}
                      placeholder="请输入密码"
                      className="flex-1 py-3 text-sm text-foreground outline-none bg-transparent"
                    />
                  </div>
                )}
              </div>
            )}

            {/* 验证码输入 */}
            {codeSent && codeMode === "sms" && (
              <div className="rounded-xl bg-neutral-50 border border-neutral-100 overflow-hidden mb-3">
                <input
                  type="tel"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="请输入短信验证码"
                  className="w-full px-4 py-3 text-sm text-foreground outline-none bg-transparent"
                  autoFocus
                />
              </div>
            )}

            {/* 找回密码流程提示 */}
            {resetPasswordMode && codeSent && (
              <p className="text-xs text-muted-foreground text-center mb-3">验证通过后，将为该手机号重设登录密码</p>
            )}

            {/* 记住账号 */}
            {!codeSent && codeMode === "sms" && (
              <label className="mb-3 flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={rememberAccount} onChange={(event) => setRememberAccount(event.target.checked)} className="h-4 w-4 rounded accent-primary" />
                记住此账号（仅保存在本机）
              </label>
            )}

            {/* 主操作按钮 */}
            {codeMode === "sms" ? (
              !codeSent ? (
                <button
                  onClick={handleSendCode}
                  disabled={!identityValid || sendingCode || countdown > 0}
                  className={`w-full h-11 rounded-xl text-sm font-medium transition-colors ${
                    identityValid && !sendingCode && countdown === 0
                      ? "bg-primary text-white hover:bg-primary/90"
                      : "bg-neutral-200 text-muted-foreground"
                  }`}
                >
                  {sendingCode ? "发送中..." : countdown > 0 ? `${countdown}秒后重发` : "获取验证码"}
                </button>
              ) : (
                <>
                  <button
                    onClick={handleVerify}
                    disabled={!canSubmit || verifying}
                    className={`w-full h-11 rounded-xl text-sm font-medium transition-colors ${
                      canSubmit && !verifying
                        ? "bg-primary text-white hover:bg-primary/90"
                        : "bg-neutral-200 text-muted-foreground"
                    }`}
                  >
                    {verifying ? "验证中..." : resetPasswordMode ? "验证并重置" : "登录/注册"}
                  </button>
                  <button type="button" onClick={() => { setCodeSent(false); setCode(""); setCountdown(0); setError(""); setHint(""); }} className="mt-2 w-full text-xs text-muted-foreground hover:text-primary">
                    更换手机号
                  </button>
                </>
              )
            ) : (
              <button
                onClick={handlePasswordLogin}
                disabled={!identityValid || !pwd || verifying}
                className={`w-full h-11 rounded-xl text-sm font-medium transition-colors ${
                  identityValid && pwd && !verifying
                    ? "bg-primary text-white hover:bg-primary/90"
                    : "bg-neutral-200 text-muted-foreground"
                }`}
              >
                {verifying ? "登录中..." : "登录"}
              </button>
            )}

            {/* 忘记密码 */}
            <div className="mt-2 flex justify-center">
              <button type="button" onClick={handleForgotPassword} className="text-xs text-muted-foreground hover:text-primary">
                忘记密码？
              </button>
            </div>
          </div>
        </div>
      )}

      {EMAIL_LOGIN_ENABLED && authMode === "email" && showNormal && (
        <div className="mb-4 rounded-2xl bg-white shadow-sm overflow-hidden p-3">
          <div className="mb-3 rounded-xl bg-neutral-50 border border-neutral-100 overflow-hidden">
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value.trimStart())}
              placeholder="请输入邮箱地址"
              className="w-full bg-transparent px-4 py-3 text-sm text-foreground outline-none"
              autoComplete="email"
              autoFocus
            />
          </div>
          <button
            onClick={handleSendCode}
            disabled={!emailValid || sendingCode || countdown > 0}
            className={`w-full h-11 rounded-xl text-sm font-medium transition-colors ${
              emailValid && !sendingCode && countdown === 0
                ? "bg-primary text-white hover:bg-primary/90"
                : "bg-neutral-200 text-muted-foreground"
            }`}
          >
            {sendingCode ? "发送中..." : countdown > 0 ? `${countdown}秒后重发` : "获取验证码"}
          </button>
        </div>
      )}

      {/* Error */}
      {error && (
        <p className="text-xs text-red-400 text-center mb-3">{error}</p>
      )}

      {/* Neutral hint (not an error) */}
      {hint && !error && (
        <p className="text-xs text-muted-foreground text-center mb-3">{hint}</p>
      )}

      {/* 其他登录方式 */}
      <div className="mt-2 mb-3">
        <div className="flex items-center gap-3 mb-3">
          <div className="flex-1 h-px bg-neutral-200" />
          <span className="text-xs text-muted-foreground">其他登录方式</span>
          <div className="flex-1 h-px bg-neutral-200" />
        </div>
        <button
          onClick={handleWechatLogin}
          disabled={wechatLoading}
          className={`w-full h-11 rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
            !wechatLoading
              ? "bg-[#07C160] text-white hover:bg-[#06AD56]"
              : "bg-neutral-200 text-muted-foreground"
          }`}
        >
          {wechatLoading ? "跳转中..." : (<><span className={!wechatLoading ? "text-white" : "text-muted-foreground"}><WechatIcon /></span>微信登录</>)}
        </button>
      </div>

      <img src="/corner-rabbit.png" alt="" className="mx-auto mt-auto w-[min(280px,85vw)] pt-8 opacity-80 pointer-events-none select-none" />
      <img src="/wardrobe-rabbit.png" alt="" className="absolute right-5 top-5 w-16 opacity-75 pointer-events-none select-none" />
    </div>
  );
}
