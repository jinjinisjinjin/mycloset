import { useState, useRef, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { User, Search, X, Sparkles, ChevronLeft, Plus } from "lucide-react";
import { loadPosts, savePosts, OutfitPost } from "@/lib/store";
import { useApp } from "@/contexts/AppContext";
import { toast } from "@/hooks/use-toast";
import ProfilePage from "@/pages/ProfilePage";

const STYLE_CATEGORIES = [
  { title: "法式", tags: ["法式", "优雅"] },
  { title: "通勤", tags: ["通勤", "职场"] },
  { title: "运动", tags: ["运动", "活力"] },
  { title: "微胖", tags: ["微胖", "显瘦"] },
  { title: "小个子", tags: ["小个子", "显高"] },
  { title: "潮流", tags: ["潮流", "街头"] },
  { title: "美式", tags: ["美式", "休闲"] },
  { title: "日系", tags: ["日系", "清新"] },
  { title: "韩系", tags: ["韩系", "甜美"] },
  { title: "极简", tags: ["极简", "基础"] },
  { title: "复古", tags: ["复古", "怀旧"] },
  { title: "甜酷", tags: ["甜酷", "混搭"] },
];

type TopTab = "follow" | "discover" | "style";

export default function Discover() {
  const location = useLocation();
  const { activeProfile } = useApp();
  const [posts, setPosts] = useState<OutfitPost[]>(loadPosts());
  const [topTab, setTopTab] = useState<TopTab>("discover");
  const [showProfile, setShowProfile] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showPublish, setShowPublish] = useState(false);
  const [editorText, setEditorText] = useState("");
  const [editorImages, setEditorImages] = useState<string[]>([]);
  const [activeStyleCat, setActiveStyleCat] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  // Open publish editor pre‑filled from TodayOutfit share
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("publish") === "1") {
      setShowPublish(true);
      const img = sessionStorage.getItem("inspiration_publish_image");
      if (img) {
        setEditorImages([img]);
        sessionStorage.removeItem("inspiration_publish_image");
      }
    }
  }, [location.search]);

  // Click outside to dismiss search
  useEffect(() => {
    if (!showSearch) return;
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSearch(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showSearch]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const remaining = 9 - editorImages.length;
    if (remaining <= 0) { toast({ title: "最多上传9张图片" }); return; }
    const toProcess = Array.from(files).slice(0, remaining);
    let loaded = 0;
    const results: string[] = [];
    toProcess.forEach(file => {
      const reader = new FileReader();
      reader.onload = ev => {
        if (ev.target?.result) results.push(ev.target.result as string);
        loaded++;
        if (loaded === toProcess.length) {
          setEditorImages(prev => [...prev, ...results].slice(0, 9));
        }
      };
      reader.readAsDataURL(file);
    });
    // Reset input so same file can be re-selected
    e.target.value = "";
  };

  const handleAIGenerate = () => {
    setEditorText("这是一套精心搭配的穿搭，风格独特，适合日常出行。✨");
    toast({ title: "AI 文案已生成" });
  };

  const handlePublish = () => {
    if (!editorText.trim() && editorImages.length === 0) return;
    const post: OutfitPost = {
      id: Date.now().toString(),
      profileId: activeProfile.id,
      profileName: activeProfile.name,
      avatarUrl: activeProfile.avatarUrl,
      items: [],
      description: editorText,
      imageUrls: editorImages,
      imageUrl: editorImages[0], // backward compat
      createdAt: new Date().toISOString(),
    };
    const updated = [post, ...posts];
    setPosts(updated);
    savePosts(updated);
    setEditorText("");
    setEditorImages([]);
    setShowPublish(false);
    toast({ title: "发布成功！" });
  };

  const filteredPosts = searchQuery.trim()
    ? posts.filter(p => p.description?.includes(searchQuery))
    : posts;

  const styleFilteredPosts = activeStyleCat
    ? posts.filter(p => p.description?.includes(activeStyleCat) || STYLE_CATEGORIES.find(s => s.title === activeStyleCat)?.tags.some(t => p.description?.includes(t)))
    : [];

  return (
    <div className="min-h-screen pb-20 warm-gradient flex flex-col">
      {/* Top nav bar */}
      <div className="sticky top-0 z-20 bg-background/80 backdrop-blur-md border-b border-border/30" ref={searchRef}>
        <div className="flex items-center px-3 py-2">
          {/* Avatar - left */}
          <button onClick={() => setShowProfile(true)}
            className="w-10 h-10 rounded-full bg-secondary/40 overflow-hidden flex items-center justify-center shrink-0 hover:ring-2 hover:ring-primary/20 transition-all">
            {activeProfile.avatarUrl ? (
              <img src={activeProfile.avatarUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-secondary flex items-center justify-center">
                <User size={20} className="text-muted-foreground/60" />
              </div>
            )}
          </button>

          {/* Center tabs */}
          <div className="flex-1 flex items-center justify-center gap-4">
            {([["follow", "关注"], ["discover", "发现"], ["style", "风格"]] as [TopTab, string][]).map(([key, label]) => (
              <button key={key} onClick={() => { setTopTab(key); setActiveStyleCat(null); }}
                className={`text-sm font-semibold pb-0.5 transition-colors border-b-2 ${
                  topTab === key ? "text-foreground border-primary" : "text-muted-foreground border-transparent"
                }`}>
                {label}
              </button>
            ))}
          </div>

          {/* Search icon - right */}
          <button onClick={() => setShowSearch(!showSearch)}
            className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:bg-secondary/60">
            <Search size={18} />
          </button>
        </div>

        {/* Search bar - expands below nav */}
        {showSearch && (
          <div className="px-3 pb-2 animate-fade-in">
            <div className="flex items-center gap-2 rounded-full bg-secondary/70 px-3 py-2">
              <Search size={14} className="text-muted-foreground shrink-0" />
              <input
                placeholder="搜索穿搭灵感..."
                className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                autoFocus
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery("")}>
                  <X size={14} className="text-muted-foreground" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Content area */}
      <div className="flex-1 px-3 pt-2">
        {/* === Follow tab === */}
        {topTab === "follow" && (
          <div className="text-center py-12">
            <p className="text-sm text-muted-foreground">关注功能即将上线</p>
            <p className="text-xs text-muted-foreground/60 mt-1">敬请期待</p>
          </div>
        )}

        {/* === Discover tab === */}
        {topTab === "discover" && (
          <div className="columns-2 gap-2 space-y-2">
            {(searchQuery ? filteredPosts : posts).map(post => (
              <div key={post.id} className="glass-card overflow-hidden break-inside-avoid animate-fade-in">
                {/* Multi-image support: imageUrls first, fallback to imageUrl */}
                {(() => {
                  const imgs = post.imageUrls?.length ? post.imageUrls : (post.imageUrl ? [post.imageUrl] : []);
                  if (imgs.length === 0) return null;
                  if (imgs.length === 1) {
                    return (
                      <div className="w-full">
                        <img src={imgs[0]} alt="" className="w-full object-cover" />
                      </div>
                    );
                  }
                  // 2+ images: compact grid
                  return (
                    <div className={`grid gap-0.5 ${imgs.length <= 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                      {imgs.slice(0, 9).map((src, i) => (
                        <div key={i} className="aspect-square overflow-hidden bg-secondary/20 relative">
                          <img src={src} alt="" className="w-full h-full object-cover" />
                          {i === 8 && imgs.length > 9 && (
                            <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                              <span className="text-white text-xs font-semibold">+{imgs.length - 9}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()}
                <div className="p-2">
                  {/* Description first — larger text */}
                  {post.description && <p className="text-xs text-foreground font-medium mb-1.5 line-clamp-4">{post.description}</p>}
                  {/* Avatar + name below — smaller */}
                  <div className="flex items-center gap-1.5">
                    <div className="w-4 h-4 rounded-full bg-secondary/60 overflow-hidden flex items-center justify-center shrink-0">
                      {post.avatarUrl ? <img src={post.avatarUrl} className="w-full h-full object-cover" /> : <span className="text-[8px]">👤</span>}
                    </div>
                    <span className="text-[9px] text-muted-foreground">{post.profileName}</span>
                  </div>
                  {post.items.length > 0 && (
                    <div className="flex flex-wrap gap-0.5 mt-1">
                      {post.items.slice(0, 3).map(item => (
                        <span key={item.id} className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[8px] text-primary font-medium">
                          {item.name || item.category}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {(searchQuery ? filteredPosts : posts).length === 0 && (
              <div className="col-span-2 text-center py-8">
                <p className="text-xs text-muted-foreground">{searchQuery ? "没有找到相关内容" : "还没有穿搭分享，快去发布吧"}</p>
              </div>
            )}
          </div>
        )}

        {/* === Style tab === */}
        {topTab === "style" && !activeStyleCat && (
          <div className="flex gap-2">
            {/* Left: style navigation - no emoji, short labels */}
            <div className="w-16 shrink-0 flex flex-col gap-1" style={{ minHeight: 'calc(100vh - 120px)' }}>
              {STYLE_CATEGORIES.map(cat => (
                <button key={cat.title} onClick={() => setActiveStyleCat(cat.title)}
                  className="flex-1 flex items-center justify-center rounded-lg bg-secondary/50 text-xs font-medium text-foreground hover:bg-secondary/80 transition-colors">
                  {cat.title}
                </button>
              ))}
            </div>
            {/* Right: hot style posts preview */}
            <div className="flex-1">
              <div className="columns-2 gap-2 space-y-2">
                {STYLE_CATEGORIES.map(cat => (
                  <div key={cat.title} className="glass-card p-3 break-inside-avoid cursor-pointer hover:bg-secondary/30 transition-colors"
                    onClick={() => setActiveStyleCat(cat.title)}>
                    <h3 className="text-xs font-semibold text-foreground">{cat.title}</h3>
                    <div className="flex flex-wrap gap-0.5 mt-1">
                      {cat.tags.map(tag => (
                        <span key={tag} className="rounded-full bg-secondary px-1.5 py-0.5 text-[9px] text-secondary-foreground">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Style detail view */}
        {topTab === "style" && activeStyleCat && (
          <div>
            <div className="flex items-center gap-2 mb-3">
              <button onClick={() => setActiveStyleCat(null)}
                className="w-7 h-7 rounded-full bg-secondary/60 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors">
                <ChevronLeft size={16} />
              </button>
              <h2 className="text-sm font-bold text-foreground">{activeStyleCat}</h2>
            </div>
            <div className="columns-2 gap-2 space-y-2">
              {styleFilteredPosts.length > 0 ? (
                styleFilteredPosts.map(post => {
                  const imgs = post.imageUrls?.length ? post.imageUrls : (post.imageUrl ? [post.imageUrl] : []);
                  return (
                  <div key={post.id} className="glass-card overflow-hidden break-inside-avoid animate-fade-in">
                    {imgs.length > 0 && (imgs.length === 1 ? (
                      <div className="w-full"><img src={imgs[0]} alt="" className="w-full object-cover" /></div>
                    ) : (
                      <div className={`grid gap-0.5 ${imgs.length <= 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                        {imgs.slice(0, 9).map((src, i) => (
                          <div key={i} className="aspect-square overflow-hidden bg-secondary/20 relative">
                            <img src={src} alt="" className="w-full h-full object-cover" />
                          </div>
                        ))}
                      </div>
                    ))}
                    <div className="p-2">
                      {post.description && <p className="text-xs text-foreground font-medium mb-1.5 line-clamp-4">{post.description}</p>}
                      <div className="flex items-center gap-1.5">
                        <div className="w-4 h-4 rounded-full bg-secondary/60 overflow-hidden flex items-center justify-center shrink-0">
                          {post.avatarUrl ? <img src={post.avatarUrl} className="w-full h-full object-cover" /> : <span className="text-[8px]">👤</span>}
                        </div>
                        <span className="text-[9px] text-muted-foreground">{post.profileName}</span>
                      </div>
                    </div>
                  </div>
                )})
              ) : (
                <div className="col-span-2 text-center py-8">
                  <p className="text-xs text-muted-foreground">该风格暂无作品，快来发布第一篇</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Publish modal - no title */}
      {showPublish && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-foreground/40 backdrop-blur-sm" onClick={() => setShowPublish(false)}>
          <div className="w-full max-w-lg bg-card rounded-t-2xl p-4 animate-fade-in" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-end mb-2">
              <button onClick={() => setShowPublish(false)}><X size={18} className="text-muted-foreground" /></button>
            </div>
            <div className="relative mb-2">
              <textarea
                placeholder="分享你的穿搭灵感文案..."
                rows={3}
                className="w-full rounded-xl bg-secondary/60 px-3 py-2 pr-10 text-sm outline-none focus:ring-2 focus:ring-primary/30 resize-none"
                value={editorText}
                onChange={e => setEditorText(e.target.value)}
              />
              <button onClick={handleAIGenerate}
                className="absolute right-2 bottom-2 w-7 h-7 rounded-full bg-white/70 flex items-center justify-center text-muted-foreground hover:bg-white hover:text-primary transition-colors"
                title="AI 生成文案"
              >
                <Sparkles size={13} />
              </button>
            </div>
            {/* Multi-image thumbnails */}
            {editorImages.length > 0 && (
              <div className="flex gap-2 mb-2 flex-wrap">
                {editorImages.map((img, i) => (
                  <div key={i} className="relative w-14 h-14 rounded-lg overflow-hidden border border-border/30 shrink-0">
                    <img src={img} alt="" className="w-full h-full object-cover" />
                    <button
                      onClick={() => setEditorImages(prev => prev.filter((_, j) => j !== i))}
                      className="absolute top-0 right-0 w-4 h-4 rounded-bl-lg bg-black/50 flex items-center justify-center text-white"
                    >
                      <X size={10} />
                    </button>
                  </div>
                ))}
                {editorImages.length < 9 && (
                  <button
                    onClick={() => fileRef.current?.click()}
                    className="w-14 h-14 rounded-lg border-2 border-dashed border-neutral-300 flex items-center justify-center text-neutral-300 hover:border-primary hover:text-primary transition-colors shrink-0"
                  >
                    <Plus size={18} />
                  </button>
                )}
              </div>
            )}
            {/* Single add button when no images yet */}
            {editorImages.length === 0 && (
              <div className="mb-2">
                <button
                  onClick={() => fileRef.current?.click()}
                  className="w-14 h-14 rounded-lg border-2 border-dashed border-neutral-300 flex items-center justify-center text-neutral-300 hover:border-primary hover:text-primary transition-colors"
                >
                  <Plus size={18} />
                </button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <div className="flex-1" />
              <button onClick={handlePublish}
                className="rounded-full bg-primary px-5 py-2 text-xs font-medium text-primary-foreground">
                发布
              </button>
            </div>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleImageUpload} multiple />
          </div>
        </div>
      )}

      {/* ── Profile slide-in panel (3/4 width from left) ── */}
      {showProfile && (
        <>
          <div className="fixed inset-0 z-[200] bg-foreground/30 backdrop-blur-sm" onClick={() => setShowProfile(false)} />
          <div className="fixed inset-y-0 left-0 z-[210] w-3/4 bg-background shadow-2xl animate-slide-in-left rounded-r-2xl overflow-hidden">
            <div className="absolute top-3 right-3 z-10">
              <button onClick={() => setShowProfile(false)} className="w-7 h-7 rounded-full bg-secondary/60 flex items-center justify-center text-muted-foreground">
                <X size={14} />
              </button>
            </div>
            <ProfilePage />
          </div>
        </>
      )}

      {/* ── FAB publish button (bottom-right) ── */}
      <button
        onClick={() => setShowPublish(true)}
        className="fixed bottom-20 right-4 z-30 w-12 h-12 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center hover:shadow-xl transition-shadow active:scale-95"
      >
        <Plus size={22} />
      </button>
    </div>
  );
}
