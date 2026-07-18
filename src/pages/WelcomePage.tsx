import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronDown, Phone, Plus, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { loadSavedAccounts, maskPhone, removeAccount, type SavedAccount } from "@/lib/supabase";

// 微信官方双气泡 logo（白色填充，置于绿色按钮上）
function WechatIcon() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor" aria-hidden="true">
      <path d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.414.414 0 0 1 .147.45l-.242 1.121a.415.415 0 0 0 .646.456l1.537-1.091a.414.414 0 0 1 .415-.045 8.69 8.69 0 0 0 2.707-.39.414.414 0 0 1 .515.231c.117.27.243.531.378.78a.414.414 0 0 1-.184.533 11.47 11.47 0 0 1-2.94 1.183.414.414 0 0 0-.237.688c.492 1.023.993 1.596 1.232 1.816a.414.414 0 0 0 .713-.197 11.76 11.76 0 0 0 .95-3.227c1.84-.152 3.526-.724 4.846-1.59a.414.414 0 0 1 .447-.044l1.515.922a.415.415 0 0 0 .645-.458l-.237-1.142a.414.414 0 0 1 .146-.452 8.624 8.624 0 0 0 2.923-5.57c0-4.054-3.89-7.342-8.692-7.342zM6.23 9.79c.69 0 1.25-.56 1.25-1.25s-.56-1.25-1.25-1.25-1.25.56-1.25 1.25.56 1.25 1.25 1.25zm5.54 0c.69 0 1.25-.56 1.25-1.25s-.56-1.25-1.25-1.25-1.25.56-1.25 1.25.56 1.25 1.25 1.25z" />
      <path d="M23.985 15.03c0-3.418-3.28-6.188-7.327-6.188-4.047 0-7.327 2.77-7.327 6.188 0 3.418 3.28 6.188 7.327 6.188.836 0 1.649-.118 2.404-.34a.415.415 0 0 1 .456.146l1.06.972a.413.413 0 0 0 .646-.456l-.181-.838a.413.413 0 0 1 .146-.451 6.29 6.29 0 0 0 2.129-4.21zm-9.61-1.523c-.525 0-.951-.426-.951-.951s.426-.951.951-.951.951.426.951.951-.426.951-.951.951zm4.82 0c-.525 0-.951-.426-.951-.951s.426-.951.951-.951.951.426.951.951-.426.951-.951.951z" />
    </svg>
  );
}

const DEV_PREVIEW_PHONE = "18888888888";
const DEV_PREVIEW_CODE = "123456";

export default function WelcomePage() {
  const navigate = useNavigate();
  const { login, verify, loginWithWechat } = useAuth();
  const [wechatLoading, setWechatLoading] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [phoneExpanded, setPhoneExpanded] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const [phone, setPhone] = useState("");
  const [useNewPhone, setUseNewPhone] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [sendingCode, setSendingCode] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [countdown, setCountdown] = useState(0);

  useEffect(() => {
    const accounts = loadSavedAccounts();
    setSavedAccounts(accounts);
    if (accounts[0]) setPhone(accounts[0].phone.replace(/^\+86/, ""));
    else setUseNewPhone(true);
  }, []);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setInterval(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  const handleAccountLogin = () => {
    setError("");
    setPhoneExpanded((value) => !value);
  };

  const selectAccount = (savedPhone: string) => {
    setPhone(savedPhone.replace(/^\+86/, ""));
    setUseNewPhone(false);
    setCodeSent(false);
    setCode("");
    setError("");
  };

  const deleteAccount = (savedPhone: string) => {
    removeAccount(savedPhone);
    const remaining = loadSavedAccounts();
    setSavedAccounts(remaining);
    if (phone === savedPhone.replace(/^\+86/, "")) {
      if (remaining[0]) selectAccount(remaining[0].phone);
      else {
        setPhone("");
        setUseNewPhone(true);
      }
    }
  };

  const handleSendCode = async () => {
    if (!agreed) {
      setError("请先同意用户协议和隐私政策");
      return;
    }
    if (!/^1[3-9]\d{9}$/.test(phone)) {
      setError("请输入正确的手机号");
      return;
    }
    if (import.meta.env.DEV && phone === DEV_PREVIEW_PHONE) {
      setError("");
      setCodeSent(true);
      setCountdown(60);
      return;
    }
    setError("");
    setSendingCode(true);
    const result = await login(`+86${phone}`);
    setSendingCode(false);
    if (!result.ok) {
      setError(result.error || "验证码发送失败，请重试");
      return;
    }
    setCodeSent(true);
    setCountdown(60);
  };

  const handleVerify = async () => {
    if (!/^\d{6}$/.test(code)) {
      setError("请输入 6 位验证码");
      return;
    }
    if (import.meta.env.DEV && phone === DEV_PREVIEW_PHONE) {
      if (code !== DEV_PREVIEW_CODE) {
        setError("本地预览验证码为 123456");
        return;
      }
      setError("");
      navigate("/profile");
      return;
    }
    setError("");
    setVerifying(true);
    const result = await verify(`+86${phone}`, code, true);
    setVerifying(false);
    if (!result.ok) {
      setError(result.error || "验证码错误，请重试");
      return;
    }
    navigate("/profile");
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
    if (!result.ok) {
      setError(result.error || "微信登录失败，请重试");
    }
  };

  return (
    <div className="app-page relative min-h-[100dvh] bg-[#F7F7F7] px-6 pt-[calc(3.25rem+28px+env(safe-area-inset-top,0px))] pb-[210px] flex flex-col items-center gap-4">
      {/* Logo */}
      <div className="mb-2 h-[84px] w-[84px] overflow-hidden rounded-[24px] bg-white shadow-[0_12px_32px_rgba(54,52,47,0.10)]">
        <img src="/logo.png" alt="穿什么呀" className="w-full h-full object-cover object-center" />
      </div>
      <h1 className="text-[22px] font-semibold tracking-[0.08em] text-[#292927]">穿什么呀</h1>
      <p className="-mt-1 text-[13px] tracking-[0.04em] text-[#8C8982]">根据天气推荐穿搭</p>

      <div className="w-full max-w-sm space-y-2.5 pt-16">
        <button
          onClick={handleAccountLogin}
          className="relative flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#454541] text-sm font-medium tracking-[0.04em] text-white shadow-[0_8px_22px_rgba(48,47,43,0.14)] transition-colors hover:bg-[#3D3D39]"
        >
          <div className="absolute -top-[65px] left-[35px] w-[75px] h-[70px] overflow-hidden z-10 pointer-events-none select-none">
            <img src="/peek-bunny.png" alt="" className="w-[75px] h-auto" />
          </div>
          <Phone size={18} />
          手机号登录
          <ChevronDown size={15} className={`absolute right-4 text-white/75 transition-transform ${phoneExpanded ? "rotate-180" : ""}`} />
        </button>

        {phoneExpanded && (
          <div className="overflow-hidden rounded-[15px] border border-[#E7E3DA] bg-[#FFFEFB] shadow-[0_5px_18px_rgba(57,54,48,0.05)]">
            {savedAccounts.length > 0 && (
              <div className="border-b border-[#ECE8DF] px-4 py-2.5">
                <p className="mb-1.5 text-[10px] tracking-[0.08em] text-[#9B978F]">最近登录</p>
                <div className="space-y-1">
                  {savedAccounts.map((account) => {
                    const nationalPhone = account.phone.replace(/^\+86/, "");
                    const selected = !useNewPhone && phone === nationalPhone;
                    return (
                      <div key={account.phone} className={`flex items-center rounded-lg px-2 py-1.5 ${selected ? "bg-[#F2F0EA]" : ""}`}>
                        <button type="button" onClick={() => selectAccount(account.phone)} className="btn-icon flex min-w-0 flex-1 items-center gap-2 text-left">
                          <span className={`flex h-5 w-5 items-center justify-center rounded-full border ${selected ? "border-[#565650] bg-[#565650] text-white" : "border-[#D8D4CA]"}`}>
                            {selected && <Check size={12} />}
                          </span>
                          <span className="text-sm text-foreground">{maskPhone(account.phone)}</span>
                        </button>
                        <button type="button" onClick={() => deleteAccount(account.phone)} className="btn-icon flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-red-50 hover:text-red-400" aria-label={`删除账号 ${maskPhone(account.phone)}`}>
                          <X size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2.5 px-4 py-3">
              <button
                type="button"
                onClick={() => { setUseNewPhone(true); setPhone(""); setCodeSent(false); setCode(""); setError(""); }}
                className={`btn-icon flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors ${useNewPhone ? "border-[#77756F] bg-[#F2F0EA] text-[#4D4C48]" : "border-[#D9D5CC] text-[#8F8B83]"}`}
                aria-label="添加新账号"
              >
                <Plus size={14} />
              </button>
              <span className="text-sm text-[#858179]">+86</span>
              <input
                type="tel"
                inputMode="numeric"
                value={useNewPhone ? phone : maskPhone(phone)}
                readOnly={!useNewPhone || codeSent}
                onChange={(event) => setPhone(event.target.value.replace(/\D/g, "").slice(0, 11))}
                onFocus={() => { if (!useNewPhone) { setUseNewPhone(true); setPhone(""); } }}
                placeholder="添加新的手机号"
                aria-label="手机号"
                className="min-w-0 flex-1 bg-transparent py-1 text-sm text-[#343330] outline-none placeholder:text-[#AAA69E]"
              />
              <button
                type="button"
                onClick={handleSendCode}
                disabled={sendingCode || countdown > 0 || !/^1[3-9]\d{9}$/.test(phone)}
                className="btn-icon shrink-0 text-[11px] font-medium tracking-[0.03em] text-[#4C4B47] disabled:text-[#B7B3AB]"
              >
                {sendingCode ? "发送中…" : countdown > 0 ? `${countdown}s` : codeSent ? "重新获取" : "获取验证码"}
              </button>
            </div>
          </div>
        )}

        {phoneExpanded && codeSent && (
          <div className="flex h-12 items-center rounded-[15px] border border-[#DDD8CD] bg-[#FFFEFB] px-4 shadow-[0_5px_18px_rgba(57,54,48,0.05)]">
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="请输入 6 位验证码"
              aria-label="验证码"
              className="min-w-0 flex-1 bg-transparent text-sm text-[#343330] outline-none placeholder:text-[#AAA69E]"
              autoFocus
            />
            <button type="button" onClick={handleVerify} disabled={verifying || code.length !== 6} className="btn-icon text-[11px] font-medium text-[#4C4B47] disabled:text-[#B7B3AB]">
              {verifying ? "验证中…" : "登录 / 注册"}
            </button>
          </div>
        )}

        <button
          onClick={handleWechatLogin}
          disabled={!agreed || wechatLoading}
          className={`flex h-11 w-full items-center justify-center gap-2 rounded-2xl border text-sm font-medium transition-colors ${
            agreed && !wechatLoading
              ? "border-[#E1DED7] bg-[#ECECEA] text-[#4B4A46] hover:bg-[#E7E7E4]"
              : "border-[#E8E4DB] bg-[#F1EFEA] text-[#AAA69E] cursor-not-allowed"
          }`}
        >
          {wechatLoading ? "跳转中..." : (<><span className={agreed ? "text-[#07A954]" : "text-[#AAA69E]"}><WechatIcon /></span>微信登录</>)}
        </button>

        <button
          onClick={() => navigate("/profile")}
          className="flex h-10 w-full items-center justify-center text-[13px] font-medium tracking-[0.04em] text-[#6D6A64] transition-colors hover:text-[#343330]"
        >
          先随便看看 <span className="ml-1 text-[#AAA69E]">→</span>
        </button>

        <p className="text-center text-[10px] tracking-[0.03em] text-[#AAA69E]">
          未注册的账号将自动注册
        </p>
      </div>

      {/* Error */}
      {error && (
        <p className="-mt-2 mb-2 text-center text-xs text-[#B76E66]">{error}</p>
      )}

      {/* Agreement */}
      <label className="-mt-4 flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => { setAgreed(e.target.checked); if (e.target.checked) setError(""); }}
          className="h-4 w-4 rounded accent-[#565650]"
        />
        <span className="text-[11px] text-[#8D8981]">
          我已阅读并同意
          <button onClick={() => navigate("/terms")} className="mx-0.5 text-[#565550]">《用户协议》</button>
          和
          <button onClick={() => navigate("/privacy")} className="mx-0.5 text-[#565550]">《隐私政策》</button>
        </span>
      </label>

      {/* 页面下方装饰：单张，左右留页边距 */}
      <img
        src="/corner-rabbit.png"
        alt=""
        className="fixed bottom-4 left-1/2 w-[min(340px,92vw)] -translate-x-1/2 h-auto opacity-90 pointer-events-none select-none z-0"
      />
    </div>
  );
}
