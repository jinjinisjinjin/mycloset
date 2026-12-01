import { useState } from "react";
import { ChevronLeft, Eye, EyeOff } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";

type SetPasswordMode = "register" | "reset" | "manage";

// 带眼睛切换的密码输入框：每个框独立管理显隐，点眼睛看明文、再点隐匿
function PwdInput({
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  autoFocus?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative bg-white rounded-xl shadow-sm overflow-hidden mb-3">
      <input
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        className="w-full px-4 py-3.5 pr-12 text-sm text-foreground outline-none bg-transparent"
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground active:scale-95 transition"
        aria-label={show ? "隐藏密码" : "显示密码"}
        tabIndex={-1}
      >
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}

export default function SetPasswordPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setPassword } = useAuth();
  const mode: SetPasswordMode = (location.state as { mode?: SetPasswordMode } | null)?.mode || "manage";
  const forced = mode !== "manage"; // register / reset 模式强制设置，不可跳过

  const [pwd, setPwd] = useState("");
  const [confirm, setConfirm] = useState("");
  const [oldPwd, setOldPwd] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const title =
    mode === "register" ? "设置登录密码" : mode === "reset" ? "重设登录密码" : "修改登录密码";
  const subtitle =
    mode === "register"
      ? "设置后可用「手机号 + 密码」直接登录"
      : mode === "reset"
        ? "请设置一个新的登录密码"
        : "验证原密码后，设置新密码";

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

    if (mode === "manage") {
      // 修改密码：需原密码，且只输一次新密码（无需二次确认）
      if (!oldPwd) {
        setError("请输入原密码");
        return;
      }
      setSubmitting(true);
      const result = await setPassword(pwd, oldPwd);
      setSubmitting(false);
      if (result.ok) {
        toast({ title: "密码修改成功", duration: 1000 });
        navigate(-1);
      } else {
        setError(result.error || "密码修改失败，请重试");
      }
    } else {
      // 设置 / 重设密码：需二次确认
      if (pwd !== confirm) {
        setError("两次输入的密码不一致");
        return;
      }
      setSubmitting(true);
      const result = await setPassword(pwd);
      setSubmitting(false);
      if (result.ok) {
        toast({ title: "密码设置成功", duration: 1000 });
        navigate("/profile", { replace: true });
      } else {
        setError(result.error || "密码设置失败，请重试");
      }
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

      {subtitle && <p className="text-xs text-muted-foreground mb-6 text-center">{subtitle}</p>}

      {mode === "manage" ? (
        <>
          <PwdInput value={oldPwd} onChange={setOldPwd} placeholder="请输入原密码" autoFocus />
          <PwdInput value={pwd} onChange={setPwd} placeholder="请输入新密码（至少8位，含字母和数字）" />
        </>
      ) : (
        <>
          <PwdInput value={pwd} onChange={setPwd} placeholder="请输入密码（至少8位，含字母和数字）" autoFocus />
          <PwdInput value={confirm} onChange={setConfirm} placeholder="请再次输入密码" />
        </>
      )}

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
    </div>
  );
}
