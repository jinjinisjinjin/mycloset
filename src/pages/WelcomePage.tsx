import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Phone } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

// 微信官方双气泡 logo（白色填充，置于绿色按钮上）
function WechatIcon() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor" aria-hidden="true">
      <path d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.414.414 0 0 1 .147.45l-.242 1.121a.415.415 0 0 0 .646.456l1.537-1.091a.414.414 0 0 1 .415-.045 8.69 8.69 0 0 0 2.707-.39.414.414 0 0 1 .515.231c.117.27.243.531.378.78a.414.414 0 0 1-.184.533 11.47 11.47 0 0 1-2.94 1.183.414.414 0 0 0-.237.688c.492 1.023.993 1.596 1.232 1.816a.414.414 0 0 0 .713-.197 11.76 11.76 0 0 0 .95-3.227c1.84-.152 3.526-.724 4.846-1.59a.414.414 0 0 1 .447-.044l1.515.922a.415.415 0 0 0 .645-.458l-.237-1.142a.414.414 0 0 1 .146-.452 8.624 8.624 0 0 0 2.923-5.57c0-4.054-3.89-7.342-8.692-7.342zM6.23 9.79c.69 0 1.25-.56 1.25-1.25s-.56-1.25-1.25-1.25-1.25.56-1.25 1.25.56 1.25 1.25 1.25zm5.54 0c.69 0 1.25-.56 1.25-1.25s-.56-1.25-1.25-1.25-1.25.56-1.25 1.25.56 1.25 1.25 1.25z" />
      <path d="M23.985 15.03c0-3.418-3.28-6.188-7.327-6.188-4.047 0-7.327 2.77-7.327 6.188 0 3.418 3.28 6.188 7.327 6.188.836 0 1.649-.118 2.404-.34a.415.415 0 0 1 .456.146l1.06.972a.413.413 0 0 0 .646-.456l-.181-.838a.413.413 0 0 1 .146-.451 6.29 6.29 0 0 0 2.129-4.21zm-9.61-1.523c-.525 0-.951-.426-.951-.951s.426-.951.951-.951.951.426.951.951-.426.951-.951.951zm4.82 0c-.525 0-.951-.426-.951-.951s.426-.951.951-.951.951.426.951.951-.426.951-.951.951z" />
    </svg>
  );
}

export default function WelcomePage() {
  const navigate = useNavigate();
  const { loginWithWechat } = useAuth();
  const [wechatLoading, setWechatLoading] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");

  const handleAccountLogin = () => {
    if (!agreed) {
      setError("请先同意用户协议和隐私政策");
      return;
    }
    setError("");
    navigate("/login");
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
    <div className="app-page relative px-6 bg-[#F7F7F7] flex flex-col items-center justify-center gap-6">
      {/* Logo */}
      <div className="w-20 h-20 rounded-2xl overflow-hidden shadow-lg mb-2">
        <img src="/logo.png" alt="穿什么呀" className="w-full h-full object-cover object-center" />
      </div>
      <h1 className="text-xl font-semibold text-foreground">穿什么呀</h1>
      <p className="text-sm text-muted-foreground -mt-2">根据天气推荐穿搭</p>

      <div className="w-full max-w-sm space-y-3 pt-12">
        <button
          onClick={handleAccountLogin}
          className="relative w-full h-12 rounded-xl bg-primary text-white text-sm font-medium flex items-center justify-center gap-2 shadow-sm hover:bg-primary/90 transition-colors"
        >
          <div className="absolute -top-[65px] left-[35px] w-[75px] h-[70px] overflow-hidden z-10 pointer-events-none select-none">
            <img src="/peek-bunny.png" alt="" className="w-[75px] h-auto" />
          </div>
          <Phone size={18} />
          手机号登录
        </button>

        <button
          onClick={handleWechatLogin}
          disabled={!agreed || wechatLoading}
          className={`w-full h-12 rounded-xl text-sm font-medium flex items-center justify-center gap-2 shadow-sm transition-colors ${
            agreed && !wechatLoading
              ? "bg-[#07C160] text-white hover:bg-[#06AD56]"
              : "bg-neutral-200 text-muted-foreground cursor-not-allowed"
          }`}
        >
          {wechatLoading ? "跳转中..." : (<><WechatIcon />微信登录</>)}
        </button>

        <button
          onClick={() => navigate("/profile")}
          className="w-full h-12 rounded-xl bg-white text-primary text-sm font-medium border border-primary flex items-center justify-center hover:bg-primary/5 transition-colors"
        >
          先随便看看
        </button>

        <p className="pt-1 text-center text-[11px] text-muted-foreground/70">
          未注册的账号将自动注册
        </p>
      </div>

      {/* Error */}
      {error && (
        <p className="-mt-2 mb-2 text-xs text-red-400 text-center">{error}</p>
      )}

      {/* Agreement */}
      <label className="flex items-center gap-2 cursor-pointer -mt-2">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => { setAgreed(e.target.checked); if (e.target.checked) setError(""); }}
          className="w-4 h-4 accent-primary rounded"
        />
        <span className="text-xs text-muted-foreground">
          我已阅读并同意
          <button onClick={() => navigate("/terms")} className="text-primary mx-0.5">《用户协议》</button>
          和
          <button onClick={() => navigate("/privacy")} className="text-primary mx-0.5">《隐私政策》</button>
        </span>
      </label>

      {/* 页面右上角装饰：拿衣架的兔子 */}
      <img
        src="/wardrobe-rabbit.png"
        alt=""
        className="fixed top-6 right-6 w-[90px] h-auto opacity-90 pointer-events-none select-none z-20"
      />

      {/* 页面下方装饰：单张，左右留页边距 */}
      <img
        src="/corner-rabbit.png"
        alt=""
        className="fixed bottom-4 left-4 right-4 mx-auto w-[320px] h-auto opacity-90 pointer-events-none select-none z-20"
      />
    </div>
  );
}
