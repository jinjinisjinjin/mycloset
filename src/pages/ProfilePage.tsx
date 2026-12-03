import { getWardrobe, getOutfits } from "@/lib/storage";
import { toast } from "@/hooks/use-toast";
import CachedImage from "@/components/CachedImage";
import { useState, useMemo, useEffect, useCallback } from "react";
import { ChevronRight, Shirt, CalendarDays, MapPin, Heart, Palette, Info, Camera, Pencil, Check, X, LogOut, Lock, CloudOff, Settings, MessageCircle, Download } from "lucide-react";

// ── 默认兔子Q版头像 ──
const RabbitAvatar = ({ size = 72 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
    {/* 背景圆 */}
    <circle cx="50" cy="50" r="48" fill="none" stroke="#333" strokeWidth="1.5" />
    {/* 左耳 */}
    <ellipse cx="34" cy="8" rx="10" ry="18" fill="none" stroke="#333" strokeWidth="1.5" />
    {/* 右耳 */}
    <ellipse cx="66" cy="8" rx="10" ry="18" fill="none" stroke="#333" strokeWidth="1.5" />
    {/* 头 */}
    <ellipse cx="50" cy="40" rx="24" ry="22" fill="none" stroke="#333" strokeWidth="1.5" />
    {/* 左眼 */}
    <circle cx="42" cy="37" r="3.5" fill="#333" />
    <circle cx="43" cy="35.5" r="1.2" fill="#FFF" />
    {/* 右眼 */}
    <circle cx="58" cy="37" r="3.5" fill="#333" />
    <circle cx="59" cy="35.5" r="1.2" fill="#FFF" />
    {/* 鼻子 */}
    <path d="M48 43 L50 46 L52 43 Z" fill="none" stroke="#333" strokeWidth="1.2" strokeLinejoin="round" />
    {/* 嘴 */}
    <path d="M44 49 Q50 53 56 49" stroke="#333" strokeWidth="1.2" fill="none" strokeLinecap="round" />
    {/* 身体 */}
    <ellipse cx="50" cy="70" rx="16" ry="12" fill="none" stroke="#333" strokeWidth="1.5" />
    {/* 前爪 */}
    <ellipse cx="38" cy="67" rx="5" ry="4" fill="none" stroke="#333" strokeWidth="1" />
    <ellipse cx="62" cy="67" rx="5" ry="4" fill="none" stroke="#333" strokeWidth="1" />
  </svg>
);
import {
  loadProfile, UserProfile,
  loadWardrobe, ClothingItem,
  loadOutfits, OutfitRecord,
  COLOR_TAGS,
} from "@/lib/store";
import { loadProfileSynced, saveProfileSynced } from "@/lib/profileSync";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { uploadAvatar } from "@/lib/storage";

const DEFAULT_AVATAR = "";
const DEFAULT_NAME = "小衣橱";
const DEFAULT_BIO = "每一件衣服都值得记录";

export default function ProfilePage() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  // ── Profile state (cloud-first on mount) ──
  const [profile, setProfile] = useState<UserProfile>(() => {
    const p = loadProfile();
    if (!p.name || p.name === "自己") p.name = DEFAULT_NAME;
    if (!p.bio) p.bio = DEFAULT_BIO;
    return p;
  });
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(profile.name || DEFAULT_NAME);
  const [editBio, setEditBio] = useState(profile.bio || DEFAULT_BIO);
  const [editAvatar, setEditAvatar] = useState(profile.avatarUrl || "");
  const [showLogoutDialog, setShowLogoutDialog] = useState(false);

  // ── Data sources ──
  const [wardrobe, setWardrobe] = useState<ClothingItem[]>(loadWardrobe);
  const [outfits, setOutfits] = useState<OutfitRecord[]>(loadOutfits);

  useEffect(() => {
    let active = true;
    void Promise.allSettled([getWardrobe(), getOutfits()]).then(([clothes, records]) => {
      if (!active) return;
      if (clothes.status === "fulfilled") setWardrobe(clothes.value);
      if (records.status === "fulfilled") setOutfits(records.value);
    });
    return () => { active = false; };
  }, []);

  // ── Statistics ──
  const stats = useMemo(() => {
    // 1. 总穿搭套数
    const totalOutfits = outfits.length;

    // 2. 累计记录天数
    const uniqueDays = new Set(outfits.map((o) => o.date)).size;

    // 3. 常用场景数
    const scenes = new Set(outfits.map((o) => o.scene).filter(Boolean));
    const sceneCount = scenes.size;

    // 4. 最常穿单品
    const itemCount: Record<string, { name: string; count: number }> = {};
    for (const rec of outfits) {
      for (const item of rec.items || []) {
        const name = item.name || item.category || "未命名";
        if (itemCount[name]) itemCount[name].count++;
        else itemCount[name] = { name, count: 1 };
      }
    }
    const topItem =
      Object.values(itemCount).sort((a, b) => b.count - a.count)[0] || null;

    // 5. 主要色系
    const colorGroupCount: Record<string, number> = {};
    wardrobe.forEach((item) => {
      const group = item.colorGroup || (item.color ? COLOR_TAGS[item.color] : undefined);
      if (group) colorGroupCount[group] = (colorGroupCount[group] || 0) + 1;
    });
    const topColorGroup = Object.entries(colorGroupCount).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

    // 5.5 常用场景
    const sceneFrequency: Record<string, number> = {};
    outfits.forEach((o) => {
      const scene = o.scene?.trim();
      if (scene && scene.toLowerCase() !== "default") sceneFrequency[scene] = (sceneFrequency[scene] || 0) + 1;
    });
    const topScene = Object.entries(sceneFrequency).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

    // 5.6 最近90天衣物利用率
    const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
    const recentItemIds = new Set(
      outfits
        .filter((o) => {
          const time = new Date(`${o.date}T00:00:00`).getTime();
          return Number.isFinite(time) && time >= cutoff;
        })
        .flatMap((o) => (o.items || []).map((item) => item.id))
    );
    const usedItemCount = wardrobe.filter((item) => recentItemIds.has(item.id)).length;
    const utilization = wardrobe.length > 0 ? Math.round((usedItemCount / wardrobe.length) * 100) : 0;

    // 6. 本月已记录天数
    const now = new Date();
    const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const monthDays = new Set(
      outfits
        .filter((o) => o.date && o.date.startsWith(thisMonth))
        .map((o) => o.date)
    );
    const monthDayCount = monthDays.size;

    return { totalOutfits, uniqueDays, sceneCount, topItem, topColorGroup, topScene, usedItemCount, utilization, monthDayCount };
  }, [outfits, wardrobe]);

  const refreshProfile = useCallback(async () => {
    const cloud = await loadProfileSynced();
    if (!cloud.name || cloud.name === "自己") cloud.name = DEFAULT_NAME;
    if (!cloud.bio) cloud.bio = DEFAULT_BIO;
    setProfile(cloud);
    // update edit state too (for inline editor)
    setEditName(cloud.name || DEFAULT_NAME);
    setEditBio(cloud.bio || DEFAULT_BIO);
    setEditAvatar(cloud.avatarUrl || "");
  }, []);

  // Refresh on mount
  useEffect(() => { refreshProfile(); }, [refreshProfile]);

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setEditAvatar(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleSaveEdit = async () => {
    let url = editAvatar;
    if (editAvatar && editAvatar.startsWith("data:")) {
      const uploaded = await uploadAvatar(editAvatar, profile.id);
      if (uploaded) {
        url = uploaded;
        setEditAvatar(uploaded);
      } else {
        // 上传失败时保留原头像，不能用空字符串覆盖现有资料。
        url = profile.avatarUrl || "";
      }
    }
    const updated: UserProfile = {
      ...profile,
      name: editName || DEFAULT_NAME,
      bio: editBio || DEFAULT_BIO,
      avatarUrl: url,
    };
    try {
      const saved = await saveProfileSynced(updated);
      setProfile(saved);
      setEditing(false);
    } catch (error: unknown) {
      toast({ title: "资料保存失败", description: error instanceof Error ? error.message : "请重试", variant: "destructive" });
    }
  };

  const handleCancelEdit = () => {
    setEditName(profile.name || DEFAULT_NAME);
    setEditBio(profile.bio || DEFAULT_BIO);
    setEditAvatar(profile.avatarUrl || "");
    setEditing(false);
  };

  const handleLogout = async () => {
    await logout();
    setShowLogoutDialog(false);
    navigate("/", { replace: true });
  };

  // ── Menu items ──
  const menuItems = [
    { icon: Pencil, label: "编辑资料", path: "/profile/edit" },
    { icon: Download, label: "数据与备份", path: "/settings/backup" },
    { icon: Info, label: "关于我们", path: "/profile/about" },
    { icon: MessageCircle, label: "帮助与反馈", path: "/feedback" },
    // 修改密码仅登录后可见（需要登录态 JWT 才能调用 set-password）
    ...(user ? [
      { icon: Lock, label: "修改密码", path: "/set-password" },
      { icon: Settings, label: "账号设置", path: "/settings" },
    ] : []),
  ];

  return (
    <div className="app-page app-bottom-space px-4 bg-[#F7F7F7] flex flex-col page-noscale">
      {/* ═══════ 区域一：用户信息 ═══════ */}
      <div className="flex flex-col items-center gap-3 pt-8 pb-6">
        <div className="relative">
          {editing ? (
            <label className="cursor-pointer">
              <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-[#E0E0E0] bg-neutral-100 shadow-sm">
                {editAvatar ? (
                  <CachedImage src={editAvatar} alt="" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                    <RabbitAvatar size={72} />
                  </div>
                )}
              </div>
              <div className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center shadow-sm">
                <Camera size={12} />
              </div>
              <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
            </label>
          ) : (
            <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-[#E0E0E0] bg-neutral-100 shadow-sm">
              {profile.avatarUrl ? (
                <CachedImage src={profile.avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                  <RabbitAvatar size={72} />
                </div>
              )}
            </div>
          )}
        </div>

        {editing ? (
          <div className="flex flex-col items-center gap-2">
            <input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="text-base font-semibold text-foreground text-center bg-white rounded-lg px-3 py-1 outline-none border border-[#E0E0E0] w-36"
              placeholder={DEFAULT_NAME}
              autoFocus
            />
            <input
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
              className="text-xs text-muted-foreground text-center bg-white rounded-lg px-3 py-1 outline-none border border-[#E0E0E0] w-52"
              placeholder={DEFAULT_BIO}
            />
            <div className="flex gap-2 mt-1">
              <button onClick={handleCancelEdit} className="p-1.5 rounded-full bg-neutral-200 text-muted-foreground hover:bg-neutral-300 transition-colors">
                <X size={16} />
              </button>
              <button onClick={handleSaveEdit} className="p-1.5 rounded-full bg-primary text-white hover:bg-primary/90 transition-colors">
                <Check size={16} />
              </button>
            </div>
          </div>
        ) : (
          <>
            <h2
              className="text-base font-semibold text-foreground cursor-pointer hover:text-primary transition-colors flex items-center gap-1"
              onClick={() => {
                setEditName(profile.name || DEFAULT_NAME);
                setEditBio(profile.bio || DEFAULT_BIO);
                setEditAvatar(profile.avatarUrl || "");
                setEditing(true);
              }}
            >
              {profile.name || DEFAULT_NAME} <Pencil size={11} className="text-muted-foreground" />
            </h2>
            <p
              className="text-xs text-muted-foreground -mt-1 cursor-pointer hover:text-primary transition-colors"
              onClick={() => {
                setEditName(profile.name || DEFAULT_NAME);
                setEditBio(profile.bio || DEFAULT_BIO);
                setEditAvatar(profile.avatarUrl || "");
                setEditing(true);
              }}
            >
              {profile.bio || DEFAULT_BIO}
            </p>
          </>
        )}
      </div>

      {/* 游客模式提示 + 登录入口 */}
      {!user && (
        <div className="bg-gradient-to-r from-primary/10 to-primary/5 rounded-2xl shadow-sm p-4 flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <CloudOff size={18} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground">未登录</p>
            <p className="text-xs text-muted-foreground leading-tight">数据仅保存在本机，登录后可多端同步</p>
          </div>
          <button
            onClick={() => navigate("/login")}
            className="shrink-0 bg-primary text-white text-sm font-medium px-4 py-2 rounded-xl hover:bg-primary/90 active:scale-95 transition-all"
          >
            登录
          </button>
        </div>
      )}

      {/* ═══════ 区域二：穿搭数据看板 ═══════ */}
      <div className="bg-white rounded-2xl shadow-sm p-5 mb-4">
        {/* 上半：核心数字 */}
        <div className="flex justify-between pb-4 border-b border-[#F0F0F0] mb-4">
          <div className="flex flex-col items-center flex-1">
            <span className="text-[32px] font-bold text-foreground leading-none">{stats.totalOutfits}</span>
            <span className="text-xs text-muted-foreground mt-2 flex items-center gap-0.5">
              <Shirt size={10} />总穿搭套数
            </span>
          </div>
          <div className="flex flex-col items-center flex-1">
            <span className="text-[32px] font-bold text-foreground leading-none">{stats.uniqueDays}</span>
            <span className="text-xs text-muted-foreground mt-2 flex items-center gap-0.5">
              <CalendarDays size={10} />累计天数
            </span>
          </div>
          <div className="flex flex-col items-center flex-1">
            <span className="text-[32px] font-bold text-foreground leading-none">{stats.sceneCount}</span>
            <span className="text-xs text-muted-foreground mt-2 flex items-center gap-0.5">
              <MapPin size={10} />常用场景
            </span>
          </div>
        </div>

        {/* 下半：详细数据行 */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm">
            <Heart size={14} className="text-primary shrink-0" />
            <span className="text-muted-foreground">最常穿单品</span>
            <span className="text-foreground font-medium ml-auto">
              {stats.topItem ? `${stats.topItem.name} · ${stats.topItem.count}次` : "暂无数据"}
            </span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <CalendarDays size={14} className="text-primary shrink-0" />
            <span className="text-muted-foreground">本月已记录</span>
            <span className="text-foreground font-medium ml-auto">
              {stats.monthDayCount > 0 ? `${stats.monthDayCount}天` : "本月暂无记录"}
            </span>
          </div>
        </div>
      </div>

      {/* ═══════ 区域三：衣橱洞察摘要 ═══════ */}
      <button
        onClick={() => navigate("/profile/insights")}
        className="w-full bg-white rounded-2xl shadow-sm p-5 mb-4 text-left hover:bg-neutral-50 transition-colors"
      >
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-foreground">衣橱洞察</p>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">查看详情 <ChevronRight size={14} /></span>
        </div>
        <div className="mt-4 flex items-end justify-between">
          <div>
            <p className="text-xs text-muted-foreground">衣物利用率</p>
            <p className="mt-1 text-[10px] text-muted-foreground">最近90天穿过 {stats.usedItemCount} / {wardrobe.length} 件</p>
          </div>
          <span className="text-2xl font-semibold tabular-nums text-foreground">{stats.utilization}%</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-primary" style={{ width: `${stats.utilization}%` }} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-[#F0F0F0] pt-4">
          <div>
            <p className="flex items-center gap-1 text-[10px] text-muted-foreground"><MapPin size={11} />常用场景</p>
            <p className="mt-1 text-sm font-medium text-foreground">{stats.topScene || "暂无数据"}</p>
          </div>
          <div>
            <p className="flex items-center gap-1 text-[10px] text-muted-foreground"><Palette size={11} />主要色系</p>
            <p className="mt-1 text-sm font-medium text-foreground">{stats.topColorGroup || "暂无数据"}</p>
          </div>
        </div>
      </button>

      {/* ═══════ 区域四：设置入口 ═══════ */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden mb-4">
        {menuItems.map((item, idx) => (
          <button
            key={item.label}
            onClick={() => navigate(item.path)}
            className={`w-full flex items-center gap-3 px-4 py-3.5 hover:bg-neutral-50 transition-colors text-left ${
              idx < menuItems.length - 1 ? "border-b border-[#F0F0F0]" : ""
            }`}
          >
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <item.icon size={16} className="text-primary" />
            </div>
            <span className="flex-1 text-sm font-medium text-foreground">{item.label}</span>
            <ChevronRight size={16} className="text-muted-foreground" />
          </button>
        ))}

        {/* 退出登录 — only shown when logged in */}
        {user && (
          <button
            onClick={() => setShowLogoutDialog(true)}
            className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-red-50 transition-colors text-left border-t border-[#F0F0F0]"
          >
            <div className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center shrink-0">
              <LogOut size={16} className="text-red-400" />
            </div>
            <span className="flex-1 text-sm font-medium text-red-400">退出登录</span>
          </button>
        )}
      </div>

      {/* ═══════ 退出登录确认弹窗 ═══════ */}
      {showLogoutDialog && (
        <div className="fixed inset-0 z-[200] bg-black/20 flex items-center justify-center" onClick={() => setShowLogoutDialog(false)}>
          <div className="bg-white rounded-2xl shadow-xl w-[80vw] max-w-sm p-6 animate-fade-in" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-semibold text-foreground mb-2">确认退出登录</h3>
            <p className="text-xs text-muted-foreground mb-5">
              退出后将清除当前登录状态和云端会话，但本地衣橱数据不会丢失。
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowLogoutDialog(false)}
                className="flex-1 h-10 rounded-xl bg-neutral-100 text-sm font-medium text-muted-foreground hover:bg-neutral-200 transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleLogout}
                className="flex-1 h-10 rounded-xl bg-red-500 text-sm font-medium text-white hover:bg-red-600 transition-colors"
              >
                退出登录
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 底部占位 */}
      <div className="flex-1" />
    </div>
  );
}
