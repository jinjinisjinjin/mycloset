import { useState, useEffect, useRef } from "react";
import { ChevronLeft, X, ChevronDown } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { maskPhone, loadSavedAccounts, removeAccount, type SavedAccount } from "@/lib/supabase";
import { toast } from "@/hooks/use-toast";

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, verify, loading, loginWithWechat } = useAuth();

  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [sendingCode, setSendingCode] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [wechatLoading, setWechatLoading] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const [showAccountDropdown, setShowAccountDropdown] = useState(false);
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
    setSavedAccounts(loadSavedAccounts());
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
  };

  const handleQuickLogin = (account: SavedAccount) => {
    setPhone(account.phone.replace(/^\+86/, ""));
    setCodeSent(false);
    setCode("");
    setError("");
    setShowAccountDropdown(false);
  };

  const handleRemoveAccount = (phone: string, e: React.MouseEvent) => {
    e.stopPropagation();
    removeAccount(phone);
    setSavedAccounts(loadSavedAccounts());
  };

  const handleSendCode = async () => {
    if (phone.length !== 11) {
      setError("请输入正确的手机号");
      return;
    }
    if (!agreed) {
      setError("请先同意用户协议和隐私政策");
      return;
    }
    setError("");
    setSendingCode(true);
    const result = await login(phone.startsWith("+") ? phone : `+86${phone}`);
    setSendingCode(false);
    if (result.ok) {
      setCodeSent(true);
      setCountdown(60);
      toast({ title: "验证码已发送，请查收短信" });
    } else {
      setError(result.error || "发送失败，请重试");
    }
  };

  const handleVerify = async () => {
    if (!code) return;
    setError("");
    setVerifying(true);
    const fullPhone = phone.startsWith("+") ? phone : `+86${phone}`;
    const result = await verify(fullPhone, code);
    setVerifying(false);
    if (result.ok) {
      toast({ title: "登录成功" });
      navigate("/profile", { replace: true });
    } else {
      setError(result.error || "验证码错误，请重新输入");
    }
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

  const canSubmit = phone.length === 11 && code.length >= 4 && agreed;

  return (
    <div className="min-h-[75vh] px-4 pt-4 bg-[#F7F7F7] flex flex-col">
      {/* Top bar */}
      <div className="flex items-center mb-6">
        <button onClick={() => navigate("/")} className="w-8 h-8 rounded-full bg-white flex items-center justify-center text-muted-foreground shadow-sm relative z-10">
          <ChevronLeft size={18} />
        </button>
        <h1 className="flex-1 text-center text-base font-semibold text-foreground -ml-8 pointer-events-none">输入手机号登录/注册</h1>
      </div>

      {/* Saved accounts — dropdown from phone input */}
      {savedAccounts.length > 0 && !codeSent && (
        <div className="mb-3 relative" ref={dropdownRef}>
          {/* Phone input with dropdown toggle */}
          <div
            className="bg-white rounded-xl shadow-sm overflow-hidden cursor-pointer"
            onClick={() => setShowAccountDropdown((v) => !v)}
          >
            <div className="flex items-center px-4">
              <span className="text-sm text-muted-foreground w-12">+86</span>
              <input
                type="tel"
                value={phone}
                readOnly
                className="flex-1 py-3.5 text-sm text-foreground outline-none bg-transparent cursor-pointer pointer-events-none"
              />
              {showAccountDropdown ? (
                <ChevronDown size={16} className="text-muted-foreground rotate-180 transition-transform" />
              ) : (
                <ChevronDown size={16} className="text-muted-foreground transition-transform" />
              )}
            </div>
          </div>

          {/* Account dropdown list */}
          {showAccountDropdown && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-lg border border-neutral-100 overflow-hidden z-20 animate-fade-in">
              {(savedAccounts.filter((a) => a && a.phone)).map((acct) => (
                <div
                  key={acct.phone}
                  onClick={() => handleQuickLogin(acct)}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-neutral-50 transition-colors group cursor-pointer"
                >
                  <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <span className="text-[10px] font-medium text-primary">{acct.phone.slice(-2)}</span>
                  </div>
                  <span className="flex-1 text-left text-sm text-foreground">{maskPhone(acct.phone)}</span>
                  <button
                    onClick={(e) => handleRemoveAccount(acct.phone, e)}
                    className="w-5 h-5 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:bg-red-50 hover:text-red-400"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
              {/* Manual input option at bottom */}
              <div
                className="flex items-center gap-3 px-4 py-3 border-t border-neutral-100 hover:bg-neutral-50 transition-colors cursor-pointer"
                onClick={() => {
                  setShowAccountDropdown(false);
                  setPhone("");
                }}
              >
                <div className="w-7 h-7 rounded-full bg-neutral-100 flex items-center justify-center shrink-0">
                  <span className="text-[10px] text-muted-foreground">+</span>
                </div>
                <span className="text-sm text-muted-foreground">输入其他手机号</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Phone input (no saved accounts or already sending code) */}
      {!(savedAccounts.length > 0 && !codeSent) && (
        <div className="bg-white rounded-xl shadow-sm overflow-hidden mb-3">
          <div className="flex items-center px-4">
            <span className="text-sm text-muted-foreground w-12">+86</span>
            <input
              type="tel"
              value={phone}
              onChange={handlePhoneChange}
              placeholder="请输入手机号"
              className="flex-1 py-3.5 text-sm text-foreground outline-none bg-transparent"
              autoFocus
            />
          </div>
        </div>
      )}

      {/* Send code */}
      {!codeSent ? (
        <button
          onClick={handleSendCode}
          disabled={phone.length !== 11 || sendingCode || countdown > 0}
          className={`w-full h-12 rounded-xl text-sm font-medium mb-3 transition-colors ${
            phone.length === 11 && !sendingCode && countdown === 0
              ? "bg-primary text-white hover:bg-primary/90"
              : "bg-neutral-200 text-muted-foreground"
          }`}
        >
          {sendingCode ? "发送中..." : countdown > 0 ? `${countdown}秒后重发` : "获取验证码"}
        </button>
      ) : (
        <>
          {/* Code input */}
          <div className="bg-white rounded-xl shadow-sm overflow-hidden mb-3">
            <input
              type="tel"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="请输入验证码"
              className="w-full px-4 py-3.5 text-sm text-foreground outline-none bg-transparent"
              autoFocus
            />
          </div>

          <button
            onClick={handleVerify}
            disabled={!canSubmit || verifying}
            className={`w-full h-12 rounded-xl text-sm font-medium mb-3 transition-colors ${
              canSubmit && !verifying
                ? "bg-primary text-white hover:bg-primary/90"
                : "bg-neutral-200 text-muted-foreground"
            }`}
          >
            {verifying ? "验证中..." : "登录/注册"}
          </button>
        </>
      )}

      {/* Error */}
      {error && (
        <p className="text-xs text-red-400 text-center mb-3">{error}</p>
      )}

      {/* WeChat login */}
      <div className="flex items-center gap-3 my-4">
        <div className="flex-1 h-px bg-neutral-200" />
        <span className="text-xs text-muted-foreground">其他登录方式</span>
        <div className="flex-1 h-px bg-neutral-200" />
      </div>

      <button
        onClick={handleWechatLogin}
        disabled={!agreed || wechatLoading}
        className={`w-full h-12 rounded-xl text-sm font-medium mb-3 flex items-center justify-center gap-2 transition-colors ${
          agreed && !wechatLoading
            ? "bg-[#07C160] text-white hover:bg-[#06AD56]"
            : "bg-neutral-200 text-muted-foreground"
        }`}
      >
        {wechatLoading ? "跳转中..." : "微信登录"}
      </button>

      {/* Agreement */}
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="w-4 h-4 accent-primary rounded"
        />
        <span className="text-xs text-muted-foreground">
          我已阅读并同意
          <button onClick={() => navigate("/terms")} className="text-primary mx-0.5">《用户协议》</button>
          和
          <button onClick={() => navigate("/privacy")} className="text-primary mx-0.5">《隐私政策》</button>
        </span>
      </label>
    </div>
  );
}
