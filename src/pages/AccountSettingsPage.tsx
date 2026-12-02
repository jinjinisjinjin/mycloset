import { syncConfiguration } from "@/lib/configurationSync";
import AccountSyncStatus from "@/components/AccountSyncStatus";
import { sb } from "@/lib/supabase";
import { useState } from "react";
import { ChevronLeft, ChevronRight, ToggleLeft, ToggleRight, AlertTriangle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { maskPhone } from "@/lib/supabase";
import { syncLocalToCloud, restoreCloudToLocal } from "@/lib/storage";
import { isCloudSyncEnabled, setCloudSyncEnabled } from "@/lib/syncPreference";
import { toast } from "@/hooks/use-toast";

export default function AccountSettingsPage() {
  const navigate = useNavigate();
  const { user, phone, logout, deleteAccount } = useAuth();
  const [cloudSync, setCloudSync] = useState(isCloudSyncEnabled);
  const [syncing, setSyncing] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleSyncToCloud = async () => {
    setSyncing(true);
    try {
      await syncConfiguration();
      const { success, failed } = await syncLocalToCloud();
      toast({ title: failed ? `${success} 条同步成功，${failed} 条待重试` : `同步完成，共 ${success} 条`, duration: 2000 });
    } catch (error: unknown) {
      toast({ title: "同步未完成，本机数据已保留", description: error instanceof Error ? error.message : "请重试" });
    } finally {
      setSyncing(false);
    }
  };

  const handleRestoreFromCloud = async () => {
    setSyncing(true);
    try {
      await syncConfiguration();
      const count = await restoreCloudToLocal();
      toast({ title: `恢复了 ${count} 条记录`, duration: 1500 });
    } catch (error: unknown) {
      toast({ title: "恢复未完成", description: error instanceof Error ? error.message : "请重试" });
    } finally {
      setSyncing(false);
    }
  };

  const handleLogout = async () => {
    const result=await logout();
    toast({ title: result.warning || "已退出登录，本地数据不受影响", duration: result.warning ? 5000 : 1000 });
    navigate("/profile", { replace: true });
  };

  const handleDeleteAccount = async () => {
    if (!deleteConfirmed || deleting) return;
    setDeleting(true);
    const result = await deleteAccount();
    setDeleting(false);
    if (!result.ok) {
      toast({ title: result.error || "注销失败，请稍后重试", duration: 2000 });
      return;
    }
    setShowDeleteDialog(false);
    if (result.warning) window.alert(result.warning);
    navigate("/", { replace: true });
    // 重建所有上下文，避免上一账号的内存资料残留。
    window.location.reload();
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

      <button onClick={() => navigate("/settings/backup")} className="w-full bg-white rounded-xl px-4 py-3 mb-3 flex justify-between"><span>数据与备份</span><ChevronRight size={16}/></button>
      {user && <button onClick={async()=>{
        const {error}=await sb.auth.signOut({scope:"others"});
        toast({title:error?"未能退出其他设备，请检查网络后重试":"已退出其他设备，当前设备保持登录"});
      }} className="w-full bg-white rounded-xl px-4 py-3 mb-3 text-left">退出其他设备登录</button>}
      {user && <AccountSyncStatus />}
      {/* Cloud sync toggle */}
      <div className="bg-white rounded-xl px-4 py-3 shadow-sm mb-3 flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-foreground">云端同步</p>
          <p className="text-xs text-muted-foreground">{cloudSync ? "已开启" : "已关闭"}</p>
        </div>
        <button
          aria-label="云端同步"
          role="switch"
          aria-checked={cloudSync}
          onClick={() => {
            const enabled = !cloudSync;
            if (setCloudSyncEnabled(enabled)) setCloudSync(enabled);
            else toast({ title: "设置未能保存，请重试", variant: "destructive" });
          }}
        >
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
          disabled={syncing || !cloudSync || !user}
          className="w-full px-4 py-3.5 flex items-center border-b border-[#F0F0F0] hover:bg-neutral-50 transition-colors text-left"
        >
          <span className="flex-1 text-sm text-foreground">{syncing ? "同步中..." : "本地数据同步到云端"}</span>
          <ChevronRight size={16} className="text-muted-foreground" />
        </button>
        <button
          onClick={handleRestoreFromCloud}
          disabled={syncing || !cloudSync || !user}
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

      {/* 注销账号 */}
      <button
        onClick={() => { setDeleteConfirmed(false); setShowDeleteDialog(true); }}
        className="w-full mt-8 py-3 rounded-xl text-sm text-red-400 hover:bg-red-50 transition-colors"
      >
        注销账号
      </button>

      {/* ═══════ 注销账号确认弹窗 ═══════ */}
      {showDeleteDialog && (
        <div className="fixed inset-0 z-[200] bg-black/30 flex items-center justify-center px-6" onClick={() => { if (!deleting) setShowDeleteDialog(false); }}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 animate-fade-in" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 mb-3">
              <AlertTriangle size={18} className="text-red-500" />
              <h3 className="text-base font-semibold text-red-500">注销账号</h3>
            </div>
            <p className="text-sm text-foreground mb-2">此操作不可恢复，请谨慎考虑。</p>
            <p className="text-xs text-muted-foreground leading-relaxed mb-4">
              注销后，你的账号、衣橱单品、穿搭记录、收藏、个人资料，以及本机保存的图片缓存将被<strong className="text-red-500">永久删除</strong>。此设备上游客衣橱和其他账号的本机缓存也会清空，请先导出需要保留的备份。
            </p>
            <label className="flex items-start gap-2 mb-5 cursor-pointer">
              <input
                type="checkbox"
                checked={deleteConfirmed}
                onChange={(e) => setDeleteConfirmed(e.target.checked)}
                className="mt-0.5 accent-red-500"
              />
              <span className="text-xs text-foreground">我已知晓注销后所有数据将被永久删除，且无法恢复</span>
            </label>
            <div className="flex gap-3">
              <button
                onClick={() => setShowDeleteDialog(false)}
                disabled={deleting}
                className="flex-1 h-10 rounded-xl bg-neutral-100 text-sm font-medium text-muted-foreground hover:bg-neutral-200 transition-colors disabled:opacity-50"
              >
                取消
              </button>
              <button
                onClick={handleDeleteAccount}
                disabled={!deleteConfirmed || deleting}
                className="flex-1 h-10 rounded-xl bg-red-500 text-sm font-medium text-white hover:bg-red-600 transition-colors disabled:opacity-40"
              >
                {deleting ? "注销中..." : "确认注销"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
