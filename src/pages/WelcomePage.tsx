import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Phone } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import WechatIcon from "@/components/WechatIcon";

export default function WelcomePage() {
  const navigate = useNavigate();
  const { loginWithWechat } = useAuth();
  const [wechatLoading, setWechatLoading] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");

  const handlePhoneLogin = () => {
    // 手机号登录统一走 LoginPage（含验证码/密码子标签、忘记密码、强制设密码闭环）
    // 把欢迎页已勾选的协议状态带过去，避免到了登录页按钮仍因未同意而置灰
    navigate("/login", { state: { agreementAccepted: agreed } });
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
        {/* 手机号登录：跳转到统一登录页 */}
        <button
          onClick={handlePhoneLogin}
          className="relative flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#454541] text-sm font-medium tracking-[0.04em] text-white shadow-[0_8px_22px_rgba(48,47,43,0.14)] transition-colors hover:bg-[#3D3D39]"
        >
          <div className="absolute -top-[65px] left-[35px] w-[75px] h-[70px] overflow-hidden z-10 pointer-events-none select-none">
            <img src="/peek-bunny.png" alt="" className="w-[75px] h-auto" />
          </div>
          <Phone size={18} />
          手机号登录
        </button>

        {/* 微信登录 */}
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

        {/* 先随便看看 */}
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
