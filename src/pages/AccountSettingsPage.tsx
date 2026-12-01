import { useState } from "react";
import { ChevronLeft, ChevronRight, ToggleLeft, ToggleRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { maskPhone } from "@/lib/supabase";
import { syncLocalToCloud, restoreCloudToLocal } from "@/lib/storage";
import { toast } from "@/hooks/use-toast";

export default function AccountSettingsPage() {
  const navigate = useNavigate();
  const { user, phone, logout } = useAuth();
  const [cloudSync, setCloudSync] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const handleSyncToCloud = async () => {
    setSyncing(true);
    const { success, failed } = await syncLocalToCloud();
    setSyncing(false);
    toast({ title: `同步完成：${success} 条成功${failed > 0 ? `，${failed} 条失败` : ""}`, duration: 1000 });
  };

  const handleRestoreFromCloud = async () => {
    setSyncing(true);
    const count = await restoreCloudToLocal();
    setSyncing(false);
    toast({ title: `从云端恢复了 ${count} 条数据`, duration: 1000 });
  };

  const handleLogout = () => {
    logout();
    toast({ title: "已退出登录，本地数据不受影响", duration: 1000 });
    navigate("/profile", { replace: true });
  };

  return (
    <div className="app-page app-bottom-space px-4 pt-4 bg-[#F7F7F7] flex flex-col">
      {/* Top bar */}
      <div className="flex items-center mb-4">
        <button onClick={() => navigate("/profile")} className="w-8 h-8 rounded-full bg-white flex items-center justify-center text-muted-foreground shadow-sm hover:bg-neutral-100 transition-colors relative z-10">
          <ChevronLeft size={18} />
        </button>
        <h1 className="flex-1 text-center text-base font-semibold text-foreground -ml-8 pointer-events-none">账号设置</h1>
      </div>

      {/* Phone */}
      <div className="bg-white rounded-xl px-4 py-3 shadow-sm mb-3">
        <p className="text-xs text-muted-foreground">当前手机号</p>
        <p className="text-sm font-medium text-foreground">{maskPhone(phone || "") || "未绑定"}</p>
      </div>

      {/* Set password */}
      <button
        onClick={() => navigate("/set-password", { state: { mode: "manage" } })}
        className="w-full bg-white rounded-xl px-4 py-3 shadow-sm mb-3 flex items-center justify-between text-left"
      >
        <span className="text-sm font-medium text-foreground">设置 / 修改密码</span>
        <ChevronRight size={16} className="text-muted-foreground" />
      </button>

      {/* Cloud sync toggle */}
      <div className="bg-white rounded-xl px-4 py-3 shadow-sm mb-3 flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-foreground">云端同步</p>
          <p className="text-xs text-muted-foreground">{cloudSync ? "已开启" : "已关闭"}</p>
        </div>
        <button onClick={() => setCloudSync((v) => !v)}>
          {cloudSync ? (
            <ToggleRight size={28} className="text-primary" />
          ) : (
            <ToggleLeft size={28} className="text-muted-foreground" />
          )}
        </button>
      </div>

      {/* Manual sync */}
      <div className="bg-white rounded-xl shadow-sm overflow-hidden mb-6">
        <button
          onClick={handleSyncToCloud}
          disabled={syncing}
          className="w-full px-4 py-3.5 flex items-center border-b border-[#F0F0F0] hover:bg-neutral-50 transition-colors text-left"
        >
          <span className="flex-1 text-sm text-foreground">{syncing ? "同步中..." : "本地数据同步到云端"}</span>
          <ChevronRight size={16} className="text-muted-foreground" />
        </button>
        <button
          onClick={handleRestoreFromCloud}
          disabled={syncing}
          className="w-full px-4 py-3.5 flex items-center hover:bg-neutral-50 transition-colors text-left"
        >
          <span className="flex-1 text-sm text-foreground">从云端恢复数据到本机</span>
          <ChevronRight size={16} className="text-muted-foreground" />
        </button>
      </div>

      {/* Logout */}
      <button
        onClick={handleLogout}
        className="w-full py-3 rounded-xl text-sm font-medium text-red-400 border border-red-200 bg-white hover:bg-red-50 transition-colors"
      >
        退出登录
      </button>

      <p className="text-[10px] text-muted-foreground text-center mt-3">
        退出后新数据仅存本地，云端数据不受影响
      </p>
    </div>
  );
}
