import { useState, useRef, useEffect, useCallback } from "react";
import { sb } from "@/lib/supabase";
import { Search, ScanLine, Menu, Camera, Users, Palette, History, Pencil, Plus, Check, X, ChevronLeft, Trash2 } from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import { UserProfile, loadPosts } from "@/lib/store";
import { toast } from "@/hooks/use-toast";
import { safeSetItem } from "@/lib/storageGuard";

const THEME_COLORS = [
  { id: "warm", label: "淡黄", hue: "45", sat: "100", light: "97" },
  { id: "purple", label: "淡紫", hue: "270", sat: "60", light: "95" },
  { id: "blue", label: "淡蓝", hue: "210", sat: "70", light: "95" },
  { id: "red", label: "淡红", hue: "0", sat: "70", light: "95" },
  { id: "white", label: "白色简约", hue: "0", sat: "0", light: "98" },
];

const MAX_PHOTOS = 8;

export default function AvatarManager() {
  const { profiles, activeProfile, switchProfile, updateProfiles, setTheme } = useApp();
  const [showMenu, setShowMenu] = useState(false);
  const [showEditForm, setShowEditForm] = useState(false);
  const [showProfileManager, setShowProfileManager] = useState(false);
  const [showTheme, setShowTheme] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [editProfile, setEditProfile] = useState<UserProfile | null>(null);
  const [newName, setNewName] = useState("");

  // Photo upload guide & uploader state
  const [showPhotoGuide, setShowPhotoGuide] = useState(false);
  const [showPhotoUploader, setShowPhotoUploader] = useState(false);
  const [uploadedPhotos, setUploadedPhotos] = useState<string[]>(() => {
    const saved = localStorage.getItem(`sk_avatar_photos_${activeProfile.id}`);
    return saved ? JSON.parse(saved) : [];
  });

  // Stats list modal
  const [statsView, setStatsView] = useState<"followers" | "following" | "likes" | null>(null);

  const avatarRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const multiPhotoRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const userId = `SK${activeProfile.id.slice(0, 8).toUpperCase()}`;
  const posts = loadPosts().filter(p => p.profileId === activeProfile.id);

  useEffect(() => {
    if (!showMenu) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showMenu]);

  // Sync uploaded photos to localStorage
  useEffect(() => {
    safeSetItem(`sk_avatar_photos_${activeProfile.id}`, JSON.stringify(uploadedPhotos));
  }, [uploadedPhotos, activeProfile.id]);

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const url = ev.target?.result as string;
      const updated = profiles.map(p => p.id === activeProfile.id ? { ...p, avatarUrl: url } : p);
      updateProfiles(updated);
    };
    reader.readAsDataURL(file);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const url = ev.target?.result as string;
      const updated = profiles.map(p => p.id === activeProfile.id ? { ...p, photoUrl: url } : p);
      updateProfiles(updated);
    };
    reader.readAsDataURL(file);
  };

  const handleMultiPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    const remaining = MAX_PHOTOS - uploadedPhotos.length;
    const toProcess = Array.from(files).slice(0, remaining);
    toProcess.forEach(file => {
      const reader = new FileReader();
      reader.onload = ev => {
        const url = ev.target?.result as string;
        setUploadedPhotos(prev => {
          if (prev.length >= MAX_PHOTOS) return prev;
          return [...prev, url];
        });
      };
      reader.readAsDataURL(file);
    });
    e.target.value = "";
  };

  const handleDeletePhoto = (index: number) => {
    setUploadedPhotos(prev => prev.filter((_, i) => i !== index));
  };

  const [isGenerating, setIsGenerating] = useState(false);

  const handleGenerateAvatar = useCallback(async () => {
    if (uploadedPhotos.length === 0) return;
    setIsGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke("generate-avatar", {
        body: { photoBase64: uploadedPhotos[0], height: activeProfile.height, weight: activeProfile.weight },
      });

      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);

      const avatarUrl = data.avatarUrl;
      if (!avatarUrl) throw new Error("未能生成数字人");

      // Only update photoUrl (reference photo) and avatarUrl (digital human for outfit page)
      // Do NOT overwrite the profile avatar (avatarUrl used in profile header is separate)
      const updated = profiles.map(p =>
        p.id === activeProfile.id
          ? { ...p, photoUrl: uploadedPhotos[0], digitalAvatarUrl: avatarUrl }
          : p
      );
      updateProfiles(updated);
      toast({ title: "数字人已生成 ✨", description: "前往「今日穿搭」查看你的数字人形象" });
      setShowPhotoUploader(false);
    } catch (err: any) {
      console.error("Avatar generation failed:", err);
      toast({ title: "生成失败", description: err.message || "请稍后重试", variant: "destructive" });
    } finally {
      setIsGenerating(false);
    }
  }, [uploadedPhotos, profiles, activeProfile.id, updateProfiles]);

  const handleSaveEdit = () => {
    if (!editProfile) return;
    const updated = profiles.map(p => p.id === editProfile.id ? editProfile : p);
    updateProfiles(updated);
    setEditProfile(null);
    setShowEditForm(false);
  };

  const handleCreateProfile = () => {
    if (!newName.trim()) return;
    const np: UserProfile = { id: Date.now().toString(), name: newName, height: 170, weight: 60 };
    updateProfiles([...profiles, np]);
    setNewName("");
    setShowAddModal(false);
  };

  const handleDeleteProfile = (id: string) => {
    if (profiles.length <= 1) return;
    const updated = profiles.filter(p => p.id !== id);
    updateProfiles(updated);
    if (activeProfile.id === id) switchProfile(updated[0].id);
  };

  const handleThemeChange = (theme: typeof THEME_COLORS[0]) => {
    setTheme(theme.id);
    setShowTheme(false);
  };

  const openModal = (setter: (v: boolean) => void) => {
    setShowMenu(false);
    setShowEditForm(false);
    setShowProfileManager(false);
    setShowTheme(false);
    setShowSearch(false);
    setShowAddModal(false);
    setShowPhotoGuide(false);
    setShowPhotoUploader(false);
    setStatsView(null);
    setter(true);
  };

  // Mock data for followers/following/likes
  const mockFollowers = Array.from({ length: 5 }, (_, i) => ({ id: `f${i}`, name: `用户${i + 1}`, avatar: "" }));
  const mockFollowing = Array.from({ length: 3 }, (_, i) => ({ id: `g${i}`, name: `博主${i + 1}`, avatar: "" }));
  const mockLikes = Array.from({ length: 4 }, (_, i) => ({ id: `l${i}`, content: `穿搭动态 #${i + 1}`, time: "2小时前" }));

  return (
    <div className="min-h-screen pb-20 avatar-manager-page">
      {/* ===== UPPER SECTION: Profile Info ===== */}
      <div className="bg-card px-4 pt-3 pb-5">
        {/* Top icons */}
        <div className="flex items-center justify-end gap-3 mb-5">
          <button className="p-1" onClick={() => openModal(setShowSearch)}>
            <Search size={20} className="text-foreground" />
          </button>
          <button className="p-1"><ScanLine size={20} className="text-foreground" /></button>
          <button className="p-1" onClick={() => setShowMenu(!showMenu)}>
            <Menu size={20} className="text-foreground" />
          </button>
        </div>

        {/* Menu dropdown */}
        {showMenu && (
          <div ref={menuRef} className="glass-card p-2 mb-2 animate-fade-in absolute right-3 top-12 z-50 w-48">
            <button onClick={() => { setShowMenu(false); setShowPhotoGuide(true); }}
              className="flex items-center gap-2 w-full px-3 py-2.5 text-sm rounded-lg hover:bg-secondary text-foreground">
              <Camera size={16} /> 上传照片
            </button>
            <button onClick={() => openModal(setShowProfileManager)}
              className="flex items-center gap-2 w-full px-3 py-2.5 text-sm rounded-lg hover:bg-secondary text-foreground">
              <Users size={16} /> 形象管理
            </button>
            <button onClick={() => openModal(setShowTheme)}
              className="flex items-center gap-2 w-full px-3 py-2.5 text-sm rounded-lg hover:bg-secondary text-foreground">
              <Palette size={16} /> 主题色设置
            </button>
            <button className="flex items-center gap-2 w-full px-3 py-2.5 text-sm rounded-lg hover:bg-secondary text-foreground">
              <History size={16} /> 浏览记录
            </button>
          </div>
        )}

        <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
        <input ref={avatarRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
        <input ref={multiPhotoRef} type="file" accept="image/*" multiple className="hidden" onChange={handleMultiPhotoUpload} />

        {/* Avatar + Name */}
        <div className="flex flex-col items-center gap-3 mb-5">
          <button onClick={() => avatarRef.current?.click()} className="relative shrink-0">
            <div className="w-20 h-20 rounded-full bg-secondary/60 overflow-hidden border-2 border-primary/30 flex items-center justify-center">
              {activeProfile.avatarUrl ? (
                <img src={activeProfile.avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-3xl">👤</span>
              )}
            </div>
          </button>
          <div className="text-center">
            <h2 className="text-lg font-bold text-foreground">{activeProfile.name}</h2>
            <p className="text-xs text-muted-foreground mt-0.5">ID: {userId}</p>
          </div>
        </div>

        {/* Stats row - clickable */}
        <div className="flex items-center justify-center gap-8 mb-4">
          <button onClick={() => openModal(v => setStatsView(v ? null : "following"))} className="flex flex-col items-center">
            <span className="text-base font-bold text-foreground">128</span>
            <span className="text-xs text-muted-foreground">关注</span>
          </button>
          <button onClick={() => openModal(v => setStatsView(v ? null : "followers"))} className="flex flex-col items-center">
            <span className="text-base font-bold text-foreground">256</span>
            <span className="text-xs text-muted-foreground">粉丝</span>
          </button>
          <button onClick={() => openModal(v => setStatsView(v ? null : "likes"))} className="flex flex-col items-center">
            <span className="text-base font-bold text-foreground">42</span>
            <span className="text-xs text-muted-foreground">获赞</span>
          </button>
        </div>

        {/* Edit button */}
        <div className="flex justify-center">
          <button onClick={() => { setEditProfile({ ...activeProfile }); openModal(setShowEditForm); }}
            className="rounded-full bg-secondary px-4 py-1.5 text-xs font-medium text-secondary-foreground flex items-center gap-1">
            <Pencil size={12} /> 编辑资料
          </button>
        </div>
      </div>

      {/* ===== LOWER SECTION: Posts ===== */}
      <div className="bg-background px-3 pt-4 min-h-[40vh]">
        {posts.length === 0 ? (
          <div className="glass-card p-8 text-center">
            <p className="text-sm text-muted-foreground">还没有发布过内容哦～</p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1.5">
            {posts.map(post => (
              <div key={post.id} className="overflow-hidden rounded-lg bg-card">
                {post.imageUrl ? (
                  <img src={post.imageUrl} alt="" className="w-full aspect-square object-cover" />
                ) : (
                  <div className="w-full aspect-square bg-secondary/40 flex items-center justify-center">
                    <span className="text-muted-foreground text-xs">无图片</span>
                  </div>
                )}
                <div className="p-1.5">
                  {post.description && <p className="text-[10px] text-foreground line-clamp-2">{post.description}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ===== MODALS ===== */}

      {/* Stats list modal */}
      {statsView && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center pt-10 bg-foreground/40 backdrop-blur-sm" onClick={() => setStatsView(null)}>
          <div className="glass-card p-4 w-[85vw] max-w-sm animate-fade-in max-h-[70vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">
                {statsView === "following" ? "关注" : statsView === "followers" ? "粉丝" : "获赞"}
              </h3>
              <button onClick={() => setStatsView(null)}><X size={18} /></button>
            </div>

            {statsView === "likes" ? (
              <div className="space-y-2">
                {mockLikes.map(l => (
                  <div key={l.id} className="flex items-center justify-between rounded-lg bg-secondary/40 px-3 py-2.5">
                    <span className="text-sm text-foreground">{l.content}</span>
                    <span className="text-xs text-muted-foreground">{l.time}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {(statsView === "following" ? mockFollowing : mockFollowers).map(u => (
                  <div key={u.id} className="flex items-center gap-3 rounded-lg bg-secondary/40 px-3 py-2.5">
                    <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center text-sm">👤</div>
                    <span className="text-sm font-medium text-foreground flex-1">{u.name}</span>
                    {statsView === "followers" && (
                      <button className="text-xs text-primary font-medium px-2 py-1 rounded bg-primary/10">关注</button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Photo upload guide - envelope style */}
      {showPhotoGuide && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-foreground/40 backdrop-blur-sm" onClick={() => setShowPhotoGuide(false)}>
          <div className="w-[88vw] max-w-sm animate-fade-in" onClick={e => e.stopPropagation()}>
            {/* Envelope flap */}
            <div className="relative">
              <div
                className="w-full h-0 border-l-[44vw] max-[448px]:border-l-[44vw] border-r-[44vw] max-[448px]:border-r-[44vw] border-t-[60px] border-l-transparent border-r-transparent"
                style={{ borderTopColor: "hsl(var(--primary) / 0.25)" }}
              />
            </div>
            {/* Envelope body */}
            <div className="bg-card border-2 border-primary/20 rounded-b-xl px-4 pt-4 pb-5 -mt-1 shadow-lg">
              <h3 className="text-base font-bold text-foreground text-center mb-3">📬 拍照上传指南</h3>

              <div className="space-y-3 text-sm text-foreground leading-relaxed">
                <div>
                  <p className="font-semibold">📸 数量</p>
                  <p className="text-muted-foreground">上传5～8张照片！</p>
                </div>
                <div>
                  <p className="font-semibold">📌 必拍角度</p>
                  <ul className="text-muted-foreground text-xs space-y-0.5 ml-1">
                    <li>• 正面全身照（站直、从头到脚）</li>
                    <li>• 左侧全身 + 右侧全身照</li>
                    <li>• 左前45°、右前45°全身照</li>
                    <li>• 正面清晰近照（五官全露）</li>
                    <li>• 微笑、轻微抬头/低头近照</li>
                  </ul>
                </div>
                <div>
                  <p className="font-semibold">✅ 拍出好看数字人小技巧</p>
                  <ul className="text-muted-foreground text-xs space-y-0.5 ml-1">
                    <li>• 光线亮亮的，别背光、别阴阳脸</li>
                    <li>• 画面清晰，不糊、不过度美颜</li>
                    <li>• 背景干净，不戴口罩、墨镜、大帽子</li>
                    <li>• 穿你想让数字人穿的衣服～</li>
                  </ul>
                </div>
                <p className="text-xs text-center text-muted-foreground italic">照片越清晰、角度越全，数字人越逼真好看哦！</p>
              </div>

              <button
                onClick={() => { setShowPhotoGuide(false); setShowPhotoUploader(true); }}
                className="mt-4 w-full rounded-lg bg-primary py-2.5 text-sm font-medium text-primary-foreground"
              >
                ✔ 已读，开始上传
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo uploader modal */}
      {showPhotoUploader && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-foreground/40 backdrop-blur-sm" onClick={() => setShowPhotoUploader(false)}>
          <div className="glass-card p-4 w-[88vw] max-w-sm animate-fade-in max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">上传照片（{uploadedPhotos.length}/{MAX_PHOTOS}）</h3>
              <button onClick={() => setShowPhotoUploader(false)}><X size={18} /></button>
            </div>

            <div className="grid grid-cols-4 gap-2 mb-4">
              {uploadedPhotos.map((photo, i) => (
                <div key={i} className="relative aspect-square rounded-lg overflow-hidden bg-secondary/40">
                  <img src={photo} alt="" className="w-full h-full object-cover" />
                  <button
                    onClick={() => handleDeletePhoto(i)}
                    className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-destructive/80 flex items-center justify-center"
                  >
                    <X size={10} className="text-destructive-foreground" />
                  </button>
                </div>
              ))}
              {uploadedPhotos.length < MAX_PHOTOS && (
                <button
                  onClick={() => multiPhotoRef.current?.click()}
                  className="aspect-square rounded-lg border-2 border-dashed border-border flex items-center justify-center hover:bg-secondary/40 transition-colors"
                >
                  <Plus size={20} className="text-muted-foreground" />
                </button>
              )}
            </div>

            <button
              onClick={handleGenerateAvatar}
              disabled={uploadedPhotos.length === 0 || isGenerating}
              className="w-full rounded-lg bg-primary py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isGenerating ? (
                <>
                  <span className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                  AI 生成中...
                </>
              ) : (
                "生成数字人"
              )}
            </button>
          </div>
        </div>
      )}

      {/* Search modal */}
      {showSearch && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center pt-16 bg-foreground/40 backdrop-blur-sm" onClick={() => setShowSearch(false)}>
          <div className="glass-card p-4 w-[85vw] max-w-sm animate-fade-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">查找好友</h3>
              <button onClick={() => setShowSearch(false)}><X size={18} /></button>
            </div>
            <input
              placeholder="输入ID或昵称搜索..."
              className="w-full rounded-lg bg-secondary/60 px-3 py-2 text-sm outline-none mb-3"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              autoFocus
            />
            {searchQuery.trim() && (
              <div className="text-sm text-muted-foreground text-center py-4">未找到匹配的用户</div>
            )}
          </div>
        </div>
      )}

      {/* Edit form modal */}
      {showEditForm && editProfile && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-foreground/40 backdrop-blur-sm" onClick={() => setShowEditForm(false)}>
          <div className="glass-card p-4 w-[80vw] max-w-sm animate-fade-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">编辑信息</h3>
              <button onClick={() => setShowEditForm(false)}><X size={18} /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-muted-foreground">昵称</label>
                <input className="w-full mt-0.5 rounded-lg bg-secondary/60 px-3 py-2 text-sm outline-none"
                  value={editProfile.name} onChange={e => setEditProfile({ ...editProfile, name: e.target.value })} />
              </div>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="text-xs text-muted-foreground">性别</label>
                  <div className="flex gap-1 mt-0.5">
                    {["male", "female"].map(g => (
                      <button key={g} onClick={() => setEditProfile({ ...editProfile, gender: g as "male" | "female" })}
                        className={`flex-1 rounded-lg py-2 text-sm font-medium transition-colors ${
                          editProfile.gender === g ? "bg-primary text-primary-foreground" : "bg-secondary/60 text-muted-foreground"
                        }`}>
                        {g === "male" ? "👨 男" : "👩 女"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="text-xs text-muted-foreground">身高 cm</label>
                  <input type="number" className="w-full mt-0.5 rounded-lg bg-secondary/60 px-3 py-2 text-sm outline-none"
                    value={editProfile.height} onChange={e => setEditProfile({ ...editProfile, height: Number(e.target.value) })} />
                </div>
                <div className="flex-1">
                  <label className="text-xs text-muted-foreground">体重 kg</label>
                  <input type="number" className="w-full mt-0.5 rounded-lg bg-secondary/60 px-3 py-2 text-sm outline-none"
                    value={editProfile.weight} onChange={e => setEditProfile({ ...editProfile, weight: Number(e.target.value) })} />
                </div>
              </div>
              <button onClick={handleSaveEdit}
                className="w-full rounded-lg bg-primary py-2.5 text-sm font-medium text-primary-foreground">保存</button>
            </div>
          </div>
        </div>
      )}

      {/* Profile manager modal */}
      {showProfileManager && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-foreground/40 backdrop-blur-sm" onClick={() => setShowProfileManager(false)}>
          <div className="glass-card p-4 w-[85vw] max-w-sm animate-fade-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">形象管理</h3>
              <div className="flex items-center gap-2">
                <button onClick={() => setShowAddModal(true)}
                  className="text-sm text-primary font-medium flex items-center gap-0.5">
                  <Plus size={14} /> 添加
                </button>
                <button onClick={() => setShowProfileManager(false)}><X size={18} /></button>
              </div>
            </div>
            <div className="space-y-1.5">
              {profiles.map(p => (
                <button key={p.id} onClick={() => { switchProfile(p.id); setShowProfileManager(false); }}
                  className={`flex items-center justify-between w-full rounded-lg px-3 py-2.5 transition-colors ${
                    activeProfile.id === p.id ? "bg-primary/10 border border-primary/30" : "bg-secondary/40"
                  }`}>
                  <div className="flex items-center gap-2">
                    {activeProfile.id === p.id && <Check size={14} className="text-primary" />}
                    <span className="text-sm font-medium text-foreground">{p.name}</span>
                  </div>
                  {profiles.length > 1 && (
                    <button onClick={(e) => { e.stopPropagation(); handleDeleteProfile(p.id); }}
                      className="text-destructive text-xs">删除</button>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Add profile modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-foreground/40 backdrop-blur-sm" onClick={() => setShowAddModal(false)}>
          <div className="glass-card p-4 w-[80vw] max-w-sm animate-fade-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">添加新形象</h3>
              <button onClick={() => setShowAddModal(false)}><X size={18} /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-muted-foreground">昵称</label>
                <input className="w-full mt-0.5 rounded-lg bg-secondary/60 px-3 py-2 text-sm outline-none"
                  placeholder="输入角色名称..."
                  value={newName} onChange={e => setNewName(e.target.value)} autoFocus />
              </div>
              <button onClick={handleCreateProfile}
                className="w-full rounded-lg bg-primary py-2.5 text-sm font-medium text-primary-foreground">添加</button>
            </div>
          </div>
        </div>
      )}

      {/* Theme picker modal */}
      {showTheme && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-foreground/40 backdrop-blur-sm" onClick={() => setShowTheme(false)}>
          <div className="glass-card p-4 w-[80vw] max-w-sm animate-fade-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">主题色设置</h3>
              <button onClick={() => setShowTheme(false)}><X size={18} /></button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {THEME_COLORS.map(t => (
                <button key={t.id} onClick={() => handleThemeChange(t)}
                  className="flex flex-col items-center gap-1.5 rounded-lg bg-secondary/40 p-3 hover:bg-secondary transition-colors">
                  <div className="w-10 h-10 rounded-full border-2 border-border/50" style={{
                    background: t.id === "white" ? "#fafafa" : `hsl(${t.hue}, ${t.sat}%, ${t.light}%)`
                  }} />
                  <span className="text-xs text-foreground">{t.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
