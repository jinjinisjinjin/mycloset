import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { ChevronLeft, ChevronRight, X, MapPin, Plus, Trash2, Heart, CheckSquare } from "lucide-react";
import { loadOutfits, loadFavorites, loadWardrobe, getAllScenes, loadCustomScenes, saveCustomScenes, type FavoriteRecord, type OutfitRecord, type ClothingItem } from "@/lib/store";
import { getOutfits, getFavorites, saveOutfits as saveOutfitsCloud, saveFavorites as saveFavoritesCloud } from "@/lib/storage";
import DropdownMenu from "@/components/DropdownMenu";
import { generateOutfitThumbnail } from "@/lib/thumbnail";
import OutfitCanvas from "@/components/OutfitCanvas";
import ThumbnailCell from "@/components/ThumbnailCell";
import CachedImage from "@/components/CachedImage";
import { toast } from "@/hooks/use-toast";

const THUMB_GRADIENT = "bg-gradient-to-b from-white via-neutral-50 to-neutral-100";

export default function OutfitCalendar() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedRecord, setSelectedRecord] = useState<OutfitRecord | null>(null);
  const [expandedScene, setExpandedScene] = useState<string | null>(null);
  const [scenes, setScenes] = useState(getAllScenes());
  const [showAddScene, setShowAddScene] = useState(false);
  const [newSceneName, setNewSceneName] = useState("");
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<FavoriteRecord[]>(loadFavorites);
  const [outfits, setOutfits] = useState<OutfitRecord[]>(loadOutfits);
  const [loadingRecords, setLoadingRecords] = useState(true);
  const quickCanvasRef = useRef<HTMLDivElement>(null);

  // ── Quick Add Modal ──
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddDate, setQuickAddDate] = useState("");
  const [quickAddItems, setQuickAddItems] = useState<ClothingItem[]>([]);
  const [quickAddSeason, setQuickAddSeason] = useState("");
  const [quickAddScene, setQuickAddScene] = useState("");
  const [quickAddSaving, setQuickAddSaving] = useState(false);
  const [quickAddCat, setQuickAddCat] = useState("全部");
  const quickAddAllScenes = useMemo(() => getAllScenes(), []);
  const quickWardrobe = useMemo(() => loadWardrobe(), []);
  const quickActiveIds = useMemo(() => new Set(quickAddItems.map(i => i.id)), [quickAddItems]);

  const handleQuickAddSave = async () => {
    if (quickAddItems.length === 0) return;
    setQuickAddSaving(true);
    try {
    const items = [...quickAddItems];
    const scene = quickAddScene || undefined;
    const season = quickAddSeason || undefined;
    const date = quickAddDate;

    // 生成缩略图（与收藏/今日穿搭完全相同的函数）
    const thumb = await generateOutfitThumbnail(quickCanvasRef.current);
    const record: OutfitRecord = {
      date, items, scene, season, thumbnail: thumb || undefined,
    };
    const o = loadOutfits();
    const idx = o.findIndex(x => x.date === date);
    if (idx >= 0) o[idx] = record;
    else o.push(record);
    setOutfits([...o]);
    try {
      await saveOutfitsCloud([...o]);
    } catch (error: unknown) {
      const localRecord = loadOutfits().find((outfit) => outfit.date === date);
      const savedLocally = JSON.stringify(localRecord) === JSON.stringify(record);
      if (!savedLocally) throw error;
      console.warn("[OutfitCalendar] cloud save failed; local copy kept", error);
      toast({ title: "已保存到本机", description: "云端同步失败，联网后可再次保存", duration: 1000 });
    }
    setQuickAddOpen(false);
    setQuickAddItems([]);
    setQuickAddSeason("");
    setQuickAddScene("");
    } catch (error: unknown) {
      console.error("[OutfitCalendar] save failed", error);
      toast({ title: "保存失败，请重试", variant: "destructive" });
    } finally {
      setQuickAddSaving(false);
    }
  };

  // ── 云端加载穿搭 + 收藏 ──
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const [outfitResult, favoriteResult] = await Promise.allSettled([getOutfits(), getFavorites()]);
      if (cancelled) return;
      setOutfits(outfitResult.status === "fulfilled" ? outfitResult.value : loadOutfits());
      setFavorites(favoriteResult.status === "fulfilled" ? favoriteResult.value : loadFavorites());
      setLoadingRecords(false);
    };
    void load();
    return () => { cancelled = true; };
  }, []);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

  const getOutfitForDate = (day: number): OutfitRecord | undefined => {
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return outfits.find((o) => o.date === dateStr);
  };

  const handleDeleteOutfit = async (date: string) => {
    const updated = outfits.filter((outfit) => outfit.date !== date);
    try {
      // 先尝试同步云端，成功再更新本地
      await saveOutfitsCloud(updated);
      setOutfits(updated);
      setSelectedRecord(null);
    } catch (error: unknown) {
      const removedLocally = !loadOutfits().some((outfit) => outfit.date === date);
      if (removedLocally) {
        setOutfits(updated);
        setSelectedRecord(null);
        console.warn("[OutfitCalendar] delete only synced locally", error);
        toast({ title: "已从本地删除", description: "云端同步失败，联网后请再试", duration: 1000 });
        return;
      }
      console.error("[OutfitCalendar] delete failed", error);
      toast({ title: "删除失败，请重试", variant: "destructive" });
    }
  };

  const handleDeleteFavorite = async (favoritedAt: string) => {
    const updated = favorites.filter((favorite) => favorite.favoritedAt !== favoritedAt);
    try {
      await saveFavoritesCloud(updated);
    } catch (error: unknown) {
      const removedLocally = !loadFavorites().some((favorite) => favorite.favoritedAt === favoritedAt);
      if (!removedLocally) {
        console.error("[OutfitCalendar] favorite delete failed", error);
        toast({ title: "删除失败，请重试", variant: "destructive" });
        return;
      }
      console.warn("[OutfitCalendar] favorite removed locally only", error);
      toast({ title: "已从本地删除", description: "云端同步失败，联网后请再试", duration: 1000 });
    }
    setFavorites(updated);
  };

  const today = new Date();
  const isToday = (day: number) =>
    today.getFullYear() === year && today.getMonth() === month && today.getDate() === day;

  const uniqueDays = new Set(outfits.map(o => o.date)).size;
  const totalOutfits = outfits.length;

  const outfitsByScene: Record<string, OutfitRecord[]> = {};
  scenes.forEach(scene => {
    const matched = outfits.filter(o => o.scene === scene);
    if (matched.length > 0) outfitsByScene[scene] = matched;
  });

  // 出行场景：只显示有穿搭的场景，按数量降序、同数量按最近穿搭时间倒序
  const sortedScenes = scenes
    .map(scene => ({ scene, items: outfitsByScene[scene] || [] }))
    .filter(s => s.items.length > 0)
    .sort((a, b) => {
      if (b.items.length !== a.items.length) return b.items.length - a.items.length;
      const maxDate = (arr: OutfitRecord[]) => Math.max(...arr.map(o => new Date(o.date || "0").getTime()));
      return maxDate(b.items) - maxDate(a.items);
    });

  const handleAddScene = () => {
    if (!newSceneName.trim()) return;
    const customs = loadCustomScenes();
    if (scenes.includes(newSceneName.trim())) return;
    const updated = [...customs, newSceneName.trim()];
    saveCustomScenes(updated);
    setScenes(getAllScenes());
    setNewSceneName("");
    setShowAddScene(false);
  };

  const days: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) days.push(null);
  for (let i = 1; i <= daysInMonth; i++) days.push(i);

  const sceneOutfits = expandedScene ? (outfitsByScene[expandedScene] || []) : [];

  /** Unified thumbnail wrapper — same size, gradient, rounding for all cards */
  const ThumbWrap = ({ src, alt = "" }: { src?: string; alt?: string }) => {
    if (!src) return null;
    return (
      <div className={`w-full h-full rounded-2xl overflow-hidden ${THUMB_GRADIENT} flex items-center justify-center p-3`}>
        {src.startsWith("data:") ? (
          <CachedImage src={src} alt={alt} className="max-w-full max-h-full rounded-xl object-contain" />
        ) : (
          <CachedImage src={src} alt={alt} className="max-w-full max-h-full rounded-xl object-contain" />
        )}
      </div>
    );
  };

  return (
    <div className="app-page app-bottom-space px-4 pt-4 warm-gradient flex flex-col">
      {/* Day counter + rabbit sketch */}
      <div className="flex items-center justify-center gap-3 mb-1">
        <svg width="36" height="40" viewBox="0 0 32 36" fill="none" className="shrink-0">
          <ellipse cx="11" cy="8" rx="3.5" ry="7" stroke="hsl(var(--primary))" strokeWidth="1.3" fill="hsl(var(--primary) / 0.08)" />
          <ellipse cx="21" cy="8" rx="3.5" ry="7" stroke="hsl(var(--primary))" strokeWidth="1.3" fill="hsl(var(--primary) / 0.08)" />
          <ellipse cx="11" cy="8" rx="1.8" ry="4.5" fill="hsl(var(--primary) / 0.15)" />
          <ellipse cx="21" cy="8" rx="1.8" ry="4.5" fill="hsl(var(--primary) / 0.15)" />
          <circle cx="16" cy="20" r="9" stroke="hsl(var(--primary))" strokeWidth="1.3" fill="hsl(var(--primary) / 0.06)" />
          <circle cx="13" cy="18.5" r="1.2" fill="hsl(var(--foreground))" />
          <circle cx="19" cy="18.5" r="1.2" fill="hsl(var(--foreground))" />
          <circle cx="13.5" cy="18" r="0.4" fill="white" />
          <circle cx="19.5" cy="18" r="0.4" fill="white" />
          <ellipse cx="16" cy="21" rx="1" ry="0.7" fill="hsl(var(--primary))" />
          <path d="M14.5 22.5 Q16 24 17.5 22.5" stroke="hsl(var(--primary))" strokeWidth="0.8" fill="none" />
          <circle cx="10.5" cy="21" r="1.5" fill="hsl(var(--primary) / 0.12)" />
          <circle cx="21.5" cy="21" r="1.5" fill="hsl(var(--primary) / 0.12)" />
          <ellipse cx="16" cy="32" rx="6" ry="4" stroke="hsl(var(--primary))" strokeWidth="1.2" fill="hsl(var(--primary) / 0.06)" />
        </svg>
        <div className="text-center">
          <p className="text-sm text-foreground font-semibold">
            {uniqueDays > 0 ? `记录穿搭的第 ${uniqueDays} 天` : "记录穿搭的第 0 天"}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            我一共有 {totalOutfits} 套穿搭
          </p>
        </div>
      </div>

      {/* Sync hint + Calendar */}
      <div className="flex justify-end mb-1 px-1">
        <p role="status" className="text-[10px] text-muted-foreground/60">{loadingRecords ? "正在读取穿搭记录…" : "在「今日穿搭」保存后自动同步"}</p>
      </div>
      <div className="glass-card p-5 flex flex-col">
        <div className="flex items-center justify-between mb-4">
          <button onClick={prevMonth} className="p-2.5 rounded-full hover:bg-secondary">
            <ChevronLeft size={20} />
          </button>
          <h2 className="text-lg font-bold">{year}年{month + 1}月</h2>
          <button onClick={nextMonth} className="p-2.5 rounded-full hover:bg-secondary">
            <ChevronRight size={20} />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-2 mb-3">
          {["日", "一", "二", "三", "四", "五", "六"].map((d) => (
            <div key={d} className="text-center text-sm text-muted-foreground font-medium py-1.5">{d}</div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-2">
          {days.map((day, idx) => {
            if (day === null) return <div key={`empty-${idx}`} />;
            const outfit = getOutfitForDate(day);
            const ds = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
            return (
              <div key={day} role="button" tabIndex={loadingRecords ? -1 : 0}
                aria-label={`查看${ds}穿搭`} aria-disabled={loadingRecords}
                onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") event.currentTarget.click(); }}
                onClick={() => { if (!loadingRecords) setSelectedRecord({ date: ds, items: outfit?.items || [], weather: outfit?.weather, scene: outfit?.scene, thumbnail: outfit?.thumbnail }); }}
                className={`rounded-2xl flex flex-col items-center justify-center text-sm py-3.5 transition-colors relative cursor-pointer ${
                  isToday(day) ? "font-semibold" : ""
                }`}
                style={{
                  backgroundColor: isToday(day) ? "#EBE3D5" : outfit ? "#F5F0E8" : "transparent",
                  color: "#5C4A3A",
                }}
              >
                <span>{day}</span>
                {outfit && outfit.items.length > 0 ? (
                  <div className="w-10 h-10 mt-0.5 rounded-xl overflow-hidden bg-background flex items-center justify-center">
                    <ThumbnailCell src={outfit.thumbnail} className="w-full h-full object-cover" logLabel={"[日历格子]"} />
                  </div>
                ) : outfit ? (
                  <span className="text-[9px] mt-0.5 text-neutral-400">服饰</span>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Module 1: Scene horizontal scroll ── */}
      <div className="mt-4">
        <h3 className="text-sm font-semibold text-foreground mb-2.5 px-1 flex items-center gap-1.5">
          <MapPin size={16} className="text-primary" />
          出行场景
        </h3>
        {sortedScenes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-neutral-300 gap-2">
            <MapPin size={32} strokeWidth={1.5} className="text-neutral-200" />
            <p className="text-xs text-muted-foreground">还没有场景穿搭</p>
            <p className="text-[10px] text-muted-foreground/60">在「今日穿搭」选择场景保存</p>
          </div>
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1 scroll-smooth" style={{ scrollSnapType: "x mandatory" }}>
            {sortedScenes.map(({ scene }) => {
              const sceneItems = outfitsByScene[scene] || [];
              const coverOutfit = sceneItems[0];
              return (
                <div
                  key={scene}
                  onClick={() => { setExpandedScene(scene); }}
                  className="shrink-0 w-[140px] rounded-3xl overflow-hidden flex flex-col cursor-pointer bg-white shadow-sm hover:shadow-md transition-all active:scale-[0.98]"
                  style={{ scrollSnapAlign: "start" }}
                >
                  <div className="relative w-full aspect-[3/4] overflow-hidden">
                  {coverOutfit?.thumbnail ? (
                    <ThumbnailCell src={coverOutfit.thumbnail} className="w-full h-full object-cover" logLabel="[场景卡片]" />
                  ) : coverOutfit?.items?.length ? (
                    <div className="w-full h-full flex flex-col gap-1 p-4 bg-gradient-to-b from-white via-neutral-50 to-neutral-100">
                      {coverOutfit.items.slice(0, 4).map((item, i) => (
                        <div key={i} className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
                          {item.imageUrl ? (
                            <CachedImage src={item.imageUrl} alt="" className="max-h-full max-w-full object-contain" />
                          ) : (
                            <span className="text-[10px] text-neutral-400">{item.category}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : null}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-3 py-2.5 pointer-events-none">
                      <p className="text-[13px] font-semibold text-white truncate">{scene}</p>
                      <p className="text-[10px] text-white/80">{sceneItems.length} 套穿搭</p>
                    </div>
                  </div>
                </div>
              );
            })}
            {/* Add scene inline card */}
            {showAddScene ? (
              <div className="shrink-0 w-[140px] rounded-3xl bg-white/60 border border-neutral-100 overflow-hidden flex flex-col items-center justify-center p-2" style={{ scrollSnapAlign: "start", height: '186px' }}>
                <input
                  autoFocus
                  placeholder="场景名"
                  className="w-full rounded-lg bg-background/60 px-2 py-1.5 text-xs outline-none text-center mb-1.5"
                  value={newSceneName}
                  onChange={e => setNewSceneName(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && handleAddScene()}
                />
                <div className="flex gap-1">
                  <button onClick={handleAddScene} className="rounded-xl bg-primary px-2 py-1 text-[10px] text-primary-foreground">确定</button>
                  <button onClick={() => setShowAddScene(false)} className="rounded-xl bg-secondary px-2 py-1 text-[10px] text-secondary-foreground">取消</button>
                </div>
              </div>
            ) : (
              <button onClick={() => setShowAddScene(true)}
                className="shrink-0 w-[140px] rounded-3xl border border-dashed border-neutral-300 bg-white/40 flex flex-col items-center justify-center hover:bg-white/70 transition-colors" style={{ height: '186px' }}>
                <Plus size={22} className="text-neutral-400" />
                <p className="text-[11px] text-muted-foreground mt-1.5">添加场景</p>
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Module 2: My Favorites horizontal scroll ── */}
      <div className="mt-4">
        <h3 className="text-sm font-semibold text-foreground mb-2.5 px-1 flex items-center gap-1.5">
          <Heart size={16} className="text-red-400" fill="currentColor" />
          我的喜欢
        </h3>
        {favorites.length > 0 ? (
          <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1 scroll-smooth" style={{ scrollSnapType: "x mandatory" }}>
            {favorites.map((fav) => (
              <div
                key={fav.favoritedAt}
                onClick={() => setFullscreenImage(fav.thumbnail || null)}
                className="shrink-0 w-[140px] rounded-3xl overflow-hidden flex flex-col cursor-pointer bg-white shadow-sm hover:shadow-md transition-all active:scale-[0.98] relative group"
                style={{ scrollSnapAlign: "start" }}
              >
                <div className="relative w-full aspect-[3/4] overflow-hidden">
                  {fav.thumbnail ? (
                    <ThumbnailCell src={fav.thumbnail} className="w-full h-full object-cover" logLabel="[我的喜欢]" />
                  ) : (
                    <div className={`w-full h-full grid gap-0.5 ${fav.items && fav.items.length > 0 ? (fav.items.length <= 4 ? 'grid-cols-2' : 'grid-cols-3') : 'grid-cols-1'}`}>
                      {fav.items && fav.items.length > 0 ? (
                        fav.items.map((item, i) => (
                          <div key={i} className="bg-neutral-50 flex items-center justify-center overflow-hidden">
                            {item.imageUrl ? (
                              <CachedImage src={item.imageUrl} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <span className="text-[9px] text-neutral-400">{item.category}</span>
                            )}
                          </div>
                        ))
                      ) : (
                        <div className="flex flex-col items-center justify-center text-neutral-300 gap-1">
                          <Heart size={24} strokeWidth={1.5} />
                          <span className="text-[10px]">暂无预览</span>
                        </div>
                      )}
                    </div>
                  )}
                  {fav.thumbnail && (
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-3 py-2.5 pointer-events-none">
                      <p className="text-[13px] font-semibold text-white truncate">
                        {fav.scene || "穿搭"}
                        {fav.season ? ` · ${fav.season.replace(/[^\u4e00-\u9fa5]/g, "")}` : ""}
                      </p>
                      <p className="text-[10px] text-white/80">{fav.date}</p>
                    </div>
                  )}
                </div>
                <button
                  onClick={e => { e.stopPropagation(); handleDeleteFavorite(fav.favoritedAt); }}
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/30 hover:bg-red-400 hover:text-white text-white flex items-center justify-center transition-colors backdrop-blur-sm"
                  title="移除收藏"
                  aria-label="移除收藏"
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-8 text-neutral-300 gap-2">
            <Heart size={32} strokeWidth={1.5} className="text-neutral-200" />
            <p className="text-xs text-muted-foreground">还没有收藏穿搭</p>
            <p className="text-[10px] text-muted-foreground/60">在今日穿搭点击爱心即可保存</p>
          </div>
        )}
      </div>

      {/* ── Date detail lightbox ── */}
      {selectedRecord && selectedRecord.thumbnail && (
        <div className="fixed inset-0 z-[200] bg-white/95 flex items-center justify-center p-4" onClick={() => setSelectedRecord(null)}>
          <div className="flex flex-col items-center max-w-[90vw]" onClick={e => e.stopPropagation()}>
            <div className={`rounded-2xl overflow-hidden flex items-center justify-center p-4 ${THUMB_GRADIENT} w-full`}>
              {selectedRecord.thumbnail.startsWith("data:") ? (
                <CachedImage src={selectedRecord.thumbnail} alt="" className="max-w-full max-h-[65vh] rounded-xl object-contain" />
              ) : (
                <CachedImage src={selectedRecord.thumbnail} alt="" className="max-w-full max-h-[65vh] rounded-xl object-contain" />
              )}
            </div>
            {(selectedRecord.scene || selectedRecord.season) && (
              <div className="flex items-center gap-2 mt-3">
                {selectedRecord.scene && <span className="rounded-full bg-primary/10 px-3 py-1 text-[11px] font-medium text-primary flex items-center gap-1"><MapPin size={11} /> {selectedRecord.scene}</span>}
                {selectedRecord.season && <span className="rounded-full bg-secondary px-3 py-1 text-[11px] text-muted-foreground">{selectedRecord.season}</span>}
              </div>
            )}
            <div className="flex items-center gap-2 mt-3">
              <button onClick={e => { e.stopPropagation(); handleDeleteOutfit(selectedRecord.date); }} className="rounded-full bg-white border border-neutral-200 px-3 py-1.5 text-[11px] text-neutral-500 hover:bg-red-50 hover:text-red-500 hover:border-red-200 flex items-center gap-1 transition-colors"><Trash2 size={12} /> 删除</button>
              <button onClick={e => { e.stopPropagation(); setSelectedRecord(null); setQuickAddDate(selectedRecord.date); setQuickAddItems(selectedRecord.items || []); setQuickAddSeason(selectedRecord.season || ""); setQuickAddScene(selectedRecord.scene || ""); setQuickAddOpen(true); }} className="rounded-full bg-primary px-4 py-1.5 text-[11px] font-medium text-primary-foreground flex items-center gap-1 hover:bg-primary/90 transition-colors">编辑穿搭</button>
            </div>
          </div>
        </div>
      )}
      {selectedRecord && !selectedRecord.thumbnail && selectedRecord.items.length > 0 && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-white/95" onClick={() => setSelectedRecord(null)}>
          <div className="glass-card p-5 w-[80vw] max-w-sm animate-fade-in relative" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setSelectedRecord(null)} className="absolute top-2 right-2"><X size={16} /></button>
            <h3 className="text-sm font-semibold mb-1.5">{selectedRecord.date} 穿搭</h3>
            <div className="grid grid-cols-2 gap-2 mb-2">
              {selectedRecord.items.map((item) => (
                <div key={item.id} className="rounded-2xl overflow-hidden bg-secondary/40 aspect-square flex items-center justify-center">
                  {item.imageUrl ? (
                    <CachedImage src={item.imageUrl} alt={item.name || item.category} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-xs text-neutral-400 truncate">{item.name || item.category}</span>
                  )}
                </div>
              ))}
            </div>
            {selectedRecord.weather && (
              <p className="text-xs text-muted-foreground mb-1">{selectedRecord.weather.icon} {selectedRecord.weather.temp}°C · {selectedRecord.weather.desc}</p>
            )}
            {selectedRecord.scene && (
              <p className="text-xs text-primary font-medium mb-1">📍 {selectedRecord.scene}</p>
            )}
            <div className="flex flex-wrap gap-1.5">
              {selectedRecord.items.map((item) => (
                <span key={item.id} className="rounded-full bg-secondary px-2.5 py-0.5 text-xs">{item.name}</span>
              ))}
            </div>
          </div>
        </div>
      )}
      {selectedRecord && !selectedRecord.thumbnail && selectedRecord.items.length === 0 && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-white/95" onClick={() => setSelectedRecord(null)}>
          <div className="glass-card p-5 w-[80vw] max-w-sm animate-fade-in relative" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setSelectedRecord(null)} className="absolute top-2 right-2"><X size={16} /></button>
            <div className="text-center py-4">
              <p className="text-xs text-muted-foreground mb-3">该日期暂无穿搭记录</p>
              <button onClick={() => { setSelectedRecord(null); setQuickAddDate(selectedRecord.date); setQuickAddItems([]); setQuickAddSeason(""); setQuickAddScene(""); setQuickAddOpen(true); }} className="inline-flex items-center gap-1 rounded-full bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground">
                <Plus size={12} /> 补充当日穿搭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Scene expanded lightbox ── */}
      {expandedScene && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-white/95" onClick={() => setExpandedScene(null)}>
          <div className="glass-card p-4 w-[90vw] max-w-md animate-fade-in relative max-h-[85vh] overflow-hidden flex flex-col rounded-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3 shrink-0">
              <h3 className="text-sm font-semibold flex items-center gap-1.5">
                <MapPin size={14} className="text-primary" />
                {expandedScene}
              </h3>
              <button onClick={() => setExpandedScene(null)}><X size={18} /></button>
            </div>
            {sceneOutfits.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">暂无该场景的穿搭记录</p>
            ) : (
              <div className="overflow-y-auto flex-1">
                <div className="grid grid-cols-2 gap-3">
                  {sceneOutfits.map((outfit, i) => (
                    <div key={i} className="rounded-2xl bg-white border border-neutral-100 overflow-hidden relative group">
                      {outfit.thumbnail ? (
                        <button
                          onClick={() => setFullscreenImage(outfit.thumbnail!)}
                          className={`w-full flex items-center justify-center p-2 ${THUMB_GRADIENT}`}
                        >
                          <CachedImage src={outfit.thumbnail} alt="" className="max-w-full max-h-full rounded-xl object-contain" />
                        </button>
                      ) : outfit.items.length > 0 ? (
                        <div className={`grid gap-px ${outfit.items.length <= 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                          {outfit.items.map((item, j) => (
                            <div key={j} className="bg-secondary/20 flex items-center justify-center overflow-hidden aspect-square">
                              {item.imageUrl ? (
                                <CachedImage src={item.imageUrl} alt="" className="w-full h-full object-cover" />
                              ) : (
                                <span className="text-[8px] text-neutral-400">{item.category}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="flex items-center justify-center bg-secondary/20" style={{ minHeight: '80px' }}>
                          <span className="text-xs text-neutral-300">-</span>
                        </div>
                      )}
                      <button
                        onClick={e => { e.stopPropagation(); handleDeleteOutfit(outfit.date); }}
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-neutral-300/70 hover:bg-red-400 hover:text-white text-neutral-600 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none group-hover:pointer-events-auto z-10"
                        title="删除穿搭"
                      >
                        <Trash2 size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Fullscreen image lightbox (white bg only) ── */}
      {fullscreenImage && (
        <div className="fixed inset-0 z-[200] bg-white/95 flex items-center justify-center p-4" onClick={() => setFullscreenImage(null)}>
          <div className={`rounded-2xl overflow-hidden flex items-center justify-center p-4 ${THUMB_GRADIENT}`}>
            {fullscreenImage.startsWith("data:") ? (
              <CachedImage src={fullscreenImage} alt="" className="max-w-full max-h-[80vh] rounded-xl object-contain" />
            ) : (
              <CachedImage src={fullscreenImage} alt="" className="max-w-full max-h-[80vh] rounded-xl object-contain" />
            )}
          </div>
        </div>
      )}

      {/* ── Quick Add Outfit Modal ── */}
      {quickAddOpen && (
        <div className="fixed inset-0 z-[300] bg-black/20 backdrop-blur-sm flex items-end sm:items-center justify-center" onClick={() => setQuickAddOpen(false)}>
          <div className="w-full sm:w-[420px] max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col animate-slide-up" onClick={e => e.stopPropagation()}>
            {/* Header — 单行布局: 日期 | 季节+场景 | 保存 */}
            <div className="shrink-0 px-4 pt-4 pb-2 border-b border-neutral-100 overflow-visible">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
                {/* 左侧：日期 */}
                <span className="text-[13px] text-muted-foreground shrink-0">
                  记录 {quickAddDate.replace(/^(\d+)-(\d+)-(\d+)$/, (_,y,m,d) => `${parseInt(m)}月${parseInt(d)}日`)} 穿搭
                </span>
                {/* 右侧：季节 + 场景 + 保存 + 关闭 */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <DropdownMenu
                    value={quickAddSeason}
                    onChange={(v) => setQuickAddSeason(v)}
                    placeholder="季节"
                    direction="auto"
                    triggerClassName={`rounded-full px-2 py-1 text-[12px] outline-none cursor-pointer transition-colors ${quickAddSeason ? "bg-primary/10 text-primary font-medium" : "bg-secondary/60 text-muted-foreground"}`}
                    items={[
                      { value: "春 🌸", label: "🌸 春" },
                      { value: "夏 ☀️", label: "☀️ 夏" },
                      { value: "秋 🍂", label: "🍂 秋" },
                      { value: "冬 ❄️", label: "❄️ 冬" },
                    ]}
                  />
                  <DropdownMenu
                    value={quickAddScene}
                    onChange={(v) => setQuickAddScene(v)}
                    placeholder="场景"
                    direction="auto"
                    triggerClassName={`rounded-full px-2 py-1 text-[12px] outline-none cursor-pointer transition-colors ${quickAddScene ? "bg-primary/10 text-primary font-medium" : "bg-secondary/60 text-muted-foreground"}`}
                    items={quickAddAllScenes.map(s => ({ value: s, label: s }))}
                  />
                  <button onClick={handleQuickAddSave} disabled={quickAddSaving || quickAddItems.length === 0}
                    className="rounded-full bg-neutral-800 px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-40 flex items-center gap-1 hover:bg-neutral-700 transition-colors shrink-0">
                    <CheckSquare size={12} />
                    {quickAddSaving ? "保存中..." : "保存穿搭"}
                  </button>
                  <button onClick={() => setQuickAddOpen(false)} className="p-1 rounded-full hover:bg-secondary shrink-0"><X size={16} /></button>
                </div>
              </div>
            </div>

            {/* Canvas */}
            <div className="flex-1 overflow-y-auto" style={{ minHeight: 0 }}>
              <div className="p-3" ref={quickCanvasRef}>
                <OutfitCanvas items={quickAddItems} onItemClick={item => setQuickAddItems(prev => prev.filter(i => i.id !== item.id))} />
              </div>

              {/* Wardrobe — horizontal category tabs + filtered grid */}
              <div className="px-3 pb-3">
                {quickWardrobe.length === 0 ? (
                  <div className="text-center py-6"><p className="text-xs text-muted-foreground">衣橱为空，请先在数字衣橱添加衣物</p></div>
                ) : (
                  <>
                    {/* Horizontal category tabs — exactly like TodayOutfit */}
                    <div className="flex gap-1.5 overflow-x-auto pb-1 scroll-smooth">
                      {["全部", ...[...new Set(quickWardrobe.map(i => i.category))]].map(cat => (
                        <button key={cat} onClick={() => setQuickAddCat(cat)}
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${quickAddCat === cat ? 'bg-neutral-800 text-white' : 'bg-white text-neutral-500 border border-neutral-200'}`}
                        >{cat}</button>
                      ))}
                    </div>
                    {/* Item grid — max 2 rows, scroll for overflow */}
                    <div className="mt-2 overflow-y-auto" style={{ maxHeight: "230px" }}>
                    <div className="grid grid-cols-4 gap-2">
                      {(quickAddCat === "全部" ? quickWardrobe : quickWardrobe.filter(i => i.category === quickAddCat)).map(item => {
                        const added = quickActiveIds.has(item.id);
                        return (
                          <button key={item.id}
                            onClick={() => {
                              if (added) setQuickAddItems(prev => prev.filter(i => i.id !== item.id));
                              else setQuickAddItems(prev => [...prev, item]);
                            }}
                            className={`rounded-xl overflow-hidden border transition-all ${added ? 'border-primary ring-1 ring-primary/30 opacity-100' : 'border-neutral-100 opacity-70 hover:opacity-100'}`}
                          >
                            <div className="aspect-square bg-secondary/20 flex items-center justify-center overflow-hidden">
                              {item.imageUrl ? (
                                <CachedImage src={item.imageUrl} alt={item.name || item.category} className="w-full h-full object-cover" />
                              ) : (
                                <span className="text-[10px] text-neutral-400">{item.category}</span>
                              )}
                            </div>
                            <div className="p-1 text-center">
                              <p className="text-[10px] font-medium truncate">{item.name || item.category}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
