import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";

type SetPasswordMode = "register" | "reset" | "manage";

export default function SetPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setPassword } = useAuth();
  const mode: SetPasswordMode = (location.state as { mode?: SetPasswordMode } | null)?.mode || "manage";
  const forced = mode !== "manage"; // register / reset 模式强制设置，不可跳过

  const [pwd, setPwd] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const title =
    mode === "register" ? "设置登录密码" : mode === "reset" ? "重设登录密码" : "修改登录密码";
  const subtitle =
    mode === "register"
      ? "为账号设置一个密码，以后可用「手机号 + 密码」直接登录"
      : mode === "reset"
        ? "请设置一个新的登录密码"
        : "设置一个新密码，用于「手机号 + 密码」登录";

  const handleSubmit = async () => {
    setError("");
    if (pwd.length < 8) {
      setError("密码至少 8 位");
      return;
    }
    if (!/[a-zA-Z]/.test(pwd) || !/\d/.test(pwd)) {
      setError("密码需同时包含字母和数字");
      return;
    }
    if (pwd !== confirm) {
      setError("两次输入的密码不一致");
      return;
    }
    setSubmitting(true);
    const result = await setPassword(pwd);
    setSubmitting(false);
    if (result.ok) {
      toast({ title: "密码设置成功" });
      // 强制模式（注册/找回）成功后进入主页；管理模式下返回来源页（个人主页或账号设置）
      if (mode === "manage") {
        navigate(-1);
      } else {
        navigate("/profile", { replace: true });
      }
    } else {
      setError(result.error || "密码设置失败，请重试");
    }
  };

  return (
    <div className="app-page app-bottom-space px-6 pt-[calc(1.5rem+env(safe-area-inset-top,0px))] bg-[#F7F7F7] flex flex-col">
      <div className="flex items-center mb-3">
        {!forced && (
          <button
            onClick={() => navigate(-1)}
            className="btn-icon w-10 h-10 rounded-full bg-white flex items-center justify-center text-muted-foreground shadow-sm relative z-10"
            aria-label="返回"
          >
            <ChevronLeft size={18} />
          </button>
        )}
        <h1 className="flex-1 text-center text-base font-semibold text-foreground -ml-10 pointer-events-none">
          {title}
        </h1>
      </div>

      <p className="text-xs text-muted-foreground mb-6 text-center">{subtitle}</p>

      <div className="bg-white rounded-xl shadow-sm overflow-hidden mb-3">
        <input
          type="password"
          value={pwd}
          onChange={(e) => setPwd(e.target.value)}
          placeholder="请输入密码（至少8位，含字母和数字）"
          className="w-full px-4 py-3.5 text-sm text-foreground outline-none bg-transparent"
          autoFocus
        />
      </div>
      <div className="bg-white rounded-xl shadow-sm overflow-hidden mb-3">
        <input
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="请再次输入密码"
          className="w-full px-4 py-3.5 text-sm text-foreground outline-none bg-transparent"
        />
      </div>

      {error && <p className="text-xs text-red-400 text-center mb-3">{error}</p>}

      <button
        onClick={handleSubmit}
        disabled={submitting}
        className={`w-full h-12 rounded-xl text-sm font-medium mb-3 transition-colors ${
          !submitting ? "bg-primary text-white hover:bg-primary/90" : "bg-neutral-200 text-muted-foreground"
        }`}
      >
        {submitting ? "提交中..." : "确认"}
      </button>

      <p className="text-[10px] text-muted-foreground text-center mt-3">
        密码用于「手机号 + 密码」登录，与短信验证码登录互不影响
      </p>
    </div>
  );
}
