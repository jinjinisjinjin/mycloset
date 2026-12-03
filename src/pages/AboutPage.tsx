import { ChevronLeft, ChevronRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { APP_VERSION, FEEDBACK_EMAIL } from '@/lib/appInfo';

export default function AboutPage() {
  const navigate = useNavigate();

  return (
    <div className="app-page app-bottom-space px-4 pt-4 bg-[#F7F7F7] flex flex-col page-noscale">
      {/* Top bar */}
      <div className="flex items-center mb-6">
        <button onClick={() => navigate('/profile')} className="w-8 h-8 rounded-full bg-white flex items-center justify-center text-muted-foreground shadow-sm hover:bg-neutral-100 transition-colors relative z-10">
          <ChevronLeft size={18} />
        </button>
        <h1 className="flex-1 text-center text-base font-semibold text-foreground -ml-8">关于我们</h1>
      </div>

      {/* Logo & intro */}
      <div className="flex flex-col items-center gap-3 py-8">
        <div className="w-16 h-16 rounded-2xl overflow-hidden shadow-md">
          <img src="/logo.png" alt="穿什么呀" className="w-full h-full object-cover object-center" />
        </div>
        <h2 className="text-base font-semibold text-foreground">穿什么呀</h2>
        <p className="text-xs text-muted-foreground">我的智能穿搭助手</p>
      </div>

      {/* Info card */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden mb-6">
        <div className="px-4 py-3.5 border-b border-[#F0F0F0]">
          <span className="text-sm text-muted-foreground">当前版本</span>
          <span className="text-sm text-foreground float-right">v{APP_VERSION}</span>
        </div>
        <div className="px-4 py-3.5 border-b border-[#F0F0F0]">
          <span className="text-sm text-muted-foreground">开发者</span>
          <span className="text-sm text-foreground float-right">jinjin</span>
        </div>
        <div className="px-4 py-3.5 border-b border-[#F0F0F0]">
          <span className="text-sm text-muted-foreground">反馈邮箱</span>
          <span className="text-sm text-foreground float-right">{FEEDBACK_EMAIL}</span>
        </div>
        <button onClick={() => navigate('/feedback')} className="w-full px-4 py-3.5 border-b border-[#F0F0F0] flex items-center text-left">
          <span className="text-sm text-muted-foreground flex-1">帮助与反馈</span><ChevronRight size={16} className="text-muted-foreground"/>
        </button>
        <button
          onClick={() => navigate("/privacy")}
          className="w-full px-4 py-3.5 border-b border-[#F0F0F0] flex items-center hover:bg-neutral-50 transition-colors text-left"
        >
          <span className="text-sm text-muted-foreground flex-1">隐私政策</span>
          <ChevronRight size={16} className="text-muted-foreground" />
        </button>
        <button
          onClick={() => navigate("/terms")}
          className="w-full px-4 py-3.5 flex items-center hover:bg-neutral-50 transition-colors text-left"
        >
          <span className="text-sm text-muted-foreground flex-1">用户协议</span>
          <ChevronRight size={16} className="text-muted-foreground" />
        </button>
      </div>

      {/* Footer */}
      <div className="flex-1" />
      <p className="text-[10px] text-muted-foreground text-center pb-4">
        © 2026 what2wear<br />
        All Rights Reserved
      </p>
    </div>
  );
}
