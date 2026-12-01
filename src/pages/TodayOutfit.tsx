import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Share2, X, Sparkles, Loader2, RefreshCw, CheckSquare, Undo2, Redo2, Heart, Trash2 } from "lucide-react";
import { generateOutfitThumbnail } from "@/lib/thumbnail";
import OutfitCanvas from "@/components/OutfitCanvas";
import FlatLaySharePoster from "@/components/FlatLaySharePoster";
import RecommendPanel from "@/components/RecommendPanel";
import { loadWardrobe, WARDROBE_CATEGORIES, ClothingItem, WeatherInfo, recommendOutfit, getAllScenes, loadCustomScenes, saveCustomScenes, getAllStyles, loadCustomStyles, saveCustomStyles, DEFAULT_OUTFIT_SCENES, DEFAULT_OUTFIT_STYLES, type OutfitRecord, type FavoriteRecord } from "@/lib/store";
import { saveOutfits, getOutfits, getWardrobe, saveFavorites as saveFavoritesCloud, getFavorites, hasPendingRecords } from "@/lib/storage";
import { saveOutfits as saveLocalOutfits, loadOutfits, saveFavorites as saveLocalFavorites, loadFavorites } from "@/lib/store";
import DropdownMenu from "@/components/DropdownMenu";
import { recommendOutfitLLM } from "@/lib/recommendOutfit";
import { validateOutfitStructure } from "@/lib/outfitValidation";
import { favoriteRecordKey, matchesFavorite } from "@/lib/favoriteIdentity";

// ── Draft persistence (survives page navigation) ──
const getDraftKey = () => {
  try { const settings = JSON.parse(localStorage.getItem("sk_settings") || "{}"); return `sk_today_draft_${settings.activeProfileId || "default"}`; } catch { return "sk_today_draft_default"; }
};
const localDateStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function saveDraft(items: ClothingItem[], season: string, scene: string, style: string) {
  try {
    safeSetItem(getDraftKey(), JSON.stringify({ items, season, scene, style, ts: Date.now() }));
  } catch (error: unknown) {
    console.warn("[TodayOutfit] 保存今日穿搭草稿失败", error);
  }
}
function loadDraft(): { items: ClothingItem[]; season: string; scene: string; style: string } | null {
  try {
    const raw = localStorage.getItem(getDraftKey());
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (Date.now() - d.ts > 86400000) { localStorage.removeItem(getDraftKey()); return null; }
    return { items: d.items || [], season: d.season || "", scene: d.scene || "", style: d.style || "" };
  } catch { return null; }
}
import { useApp } from "@/contexts/AppContext";
import { toast } from "@/hooks/use-toast";
import { getWeather, getDressingAdvice, tryRefreshCity, type ForecastDay } from "@/lib/weather";
import { safeSetItem } from "@/lib/storageGuard";
import CachedImage from "@/components/CachedImage";

const HistoryIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
  </svg>
);
const HangerIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7l7.4 6.16a1 1 0 0 1-.74 1.84H4.34a1 1 0 0 1-.74-1.84L11 7V5.73A2 2 0 0 1 12 2z" />
    <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
  </svg>
);

type ActivePanel = "none" | "wardrobe" | "recommend" | "wardrobe-recommend" | "history";

export default function TodayOutfit() {
  const { activeProfile } = useApp();
  const navigate = useNavigate();
  const recommendRef = useRef<HTMLDivElement>(null);
  const wardrobeRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);

  const [showShare, setShowShare] = useState(false);
  const [shareThumbnail, setShareThumbnail] = useState<string>("");
  const [shareThumbnailKey, setShareThumbnailKey] = useState("");
  const [sharePreparing, setSharePreparing] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ClothingItem | null>(null);
  const [activePanel, setActivePanel] = useState<ActivePanel>("none");
  const [recommendSeed, setRecommendSeed] = useState(0);
  const [wardrobeCategory, setWardrobeCategory] = useState("全部");
  const [weather, setWeather] = useState<WeatherInfo>({ temp: 22, feelsLike: 20, description: "加载中...", icon: "⏳", city: "定位中" });
  const [weatherAdvice, setWeatherAdvice] = useState("");
  const [weatherReady, setWeatherReady] = useState(false);
  const [weatherUnavailable, setWeatherUnavailable] = useState(false);
  const [locationFallback, setLocationFallback] = useState(false);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [forecast, setForecast] = useState<ForecastDay[]>([]);
  const [showForecast, setShowForecast] = useState(false);
  // 后台静默重试的坐标引用（只在兜底城市生效时重试）
  const weatherLatRef = useRef<number>(39.9042);
  const weatherLonRef = useRef<number>(116.4074);
  const weatherCityRef = useRef("定位中");
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = useRef(0);
  const [retryKey, setRetryKey] = useState(0); // 手动刷新时重置后台重试
  const [recommendedItems, setRecommendedItems] = useState<ClothingItem[]>(() => {
    const draft = loadDraft();
    return draft?.items || [];
  });
  const [candidateItems, setCandidateItems] = useState<ClothingItem[]>([]);
  const [recommendReason, setRecommendReason] = useState("");
  const [isRecommending, setIsRecommending] = useState(false);
  // AI 推荐用的「场合 / 风格偏好」维度（旧规则没有这两个维度）
  const [recommendScene, setRecommendScene] = useState("");
  const [recommendPreference, setRecommendPreference] = useState("");
  const [confirmedRecommendScene, setConfirmedRecommendScene] = useState("");
  const [confirmedRecommendPreference, setConfirmedRecommendPreference] = useState("");
  const [wardrobe, setWardrobe] = useState<ClothingItem[]>([]);
  const [wardrobeLoading, setWardrobeLoading] = useState(true);
  const [isWardrobeOpen, setIsWardrobeOpen] = useState(false);
  const [season, setSeason] = useState(() => loadDraft()?.season || "");
  const [scene, setScene] = useState(() => loadDraft()?.scene || "");
  const [outfitStyle, setOutfitStyle] = useState(() => loadDraft()?.style || "");
  const [customScenes, setCustomScenes] = useState<string[]>(() => loadCustomScenes());
  const [customStyles, setCustomStyles] = useState<string[]>(() => loadCustomStyles());
  const [undoStack, setUndoStack] = useState<ClothingItem[][]>([]);
  const [redoStack, setRedoStack] = useState<ClothingItem[][]>([]);
  const [savingOutfit, setSavingOutfit] = useState(false);
  const [savingFavorite, setSavingFavorite] = useState(false);
  const [favoriteRecords, setFavoriteRecords] = useState<FavoriteRecord[]>(loadFavorites);
  const isFavorited = favoriteRecords.some(favorite => matchesFavorite(favorite, recommendedItems, scene, season));
  const canvasRef = useRef<HTMLDivElement>(null);

  const allScenes = useMemo(() => [...DEFAULT_OUTFIT_SCENES, ...customScenes], [customScenes]);
  const allStyles = useMemo(() => [...DEFAULT_OUTFIT_STYLES, ...customStyles], [customStyles]);

  const [outfitHistory, setOutfitHistory] = useState<OutfitRecord[]>([]);
  const displayItems = recommendedItems;
  const shareCanvasKey = useMemo(
    () => JSON.stringify(recommendedItems.map((item) => [item.id, item.category, item.addedAt])),
    [recommendedItems],
  );
  const activeItemIds = useMemo(() => new Set(displayItems.map(i => i.id)), [displayItems]);
  const showWardrobe = isWardrobeOpen;
  const showRecommend = activePanel === "recommend" || activePanel === "wardrobe-recommend";
  const recommendPreferencesDirty = recommendScene !== confirmedRecommendScene || recommendPreference !== confirmedRecommendPreference;
  const filteredWardrobe = wardrobeCategory === "全部" ? wardrobe : wardrobe.filter(i => i.category === wardrobeCategory);

  useEffect(() => {
    let active = true;
    void getWardrobe().then((items) => { if (active) setWardrobe(items); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void getFavorites().then(records => { if (active) setFavoriteRecords(records); }).catch(() => {
      if (active) setFavoriteRecords(loadFavorites());
      console.warn("[TodayOutfit] 收藏读取未完成，保留本机副本");
    });
    return () => { active = false; };
  }, []);

  // ── Weather: Open-Meteo direct, cached 30min ──
  const loadWeather = useCallback(async () => {
    setWeatherLoading(true);
    // 停止之前的后台重试
    if (retryTimerRef.current) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null; }
    try {
      const { current: w, forecast: fc } = await getWeather();
      setWeatherUnavailable(false);
      setLocationFallback(Boolean(w.locationFallback));
      weatherLatRef.current = w.lat;
      weatherLonRef.current = w.lon;
      weatherCityRef.current = w.city;
      setWeather({ temp: w.temp, feelsLike: w.temp, description: w.desc, icon: w.icon, city: w.city, weatherCode: w.weatherCode });
      setWeatherAdvice(w.advice);
      setForecast(fc);
      console.log("[天气] loadWeather 完成，存入 forecast 长度:", fc.length, JSON.stringify(fc.map(f => ({date:f.date,desc:f.desc}))));
      setWeatherReady(true);
      // 触发后台重试定时器
      setRetryKey(k => k + 1);
    } catch (error: unknown) {
      console.warn("[TodayOutfit] 天气加载失败，显示不可用状态", error);
      setWeatherUnavailable(true);
      weatherCityRef.current = "";
      setWeather({ temp: 22, feelsLike: 22, description: "天气未知，请按通用搭配推荐", icon: "", city: "", weatherCode: 0 });
      setWeatherAdvice("请根据实际气温调整搭配，也可点击重试");
      setForecast([]);
      setWeatherReady(true);
      // 触发后台重试定时器
      setRetryKey(k => k + 1);
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWeather();
  }, [loadWeather]);

  // ── 从云端加载穿搭历史 ──
  useEffect(() => {
    getOutfits().then(data => {
      const sorted = [...data].sort((a, b) => b.date.localeCompare(a.date));
      setOutfitHistory(sorted);
    }).catch(() => {
      setOutfitHistory([...loadOutfits()].sort((a, b) => b.date.localeCompare(a.date)));
    });
  }, []);

  // ── 后台静默重试：分阶段递减策略 ──
  useEffect(() => {
    if (!weatherReady || weatherUnavailable || locationFallback) return;

    const cancelRef = { cancelled: false };
    retryCountRef.current = 0;

    const getDelay = (n: number): number => {
      if (n <= 3) return 10_000;
      if (n <= 6) return 30_000;
      if (n <= 10) return 120_000;
      return 300_000;
    };

    const scheduleRetry = () => {
      if (cancelRef.cancelled) return;
      retryCountRef.current += 1;
      const n = retryCountRef.current;
      const delay = getDelay(n);
      const stage = n <= 3 ? "快速" : n <= 6 ? "中速" : n <= 10 ? "慢速" : "极慢";
      console.log(`[后台静默更新] 第${n}次重试(${stage})，${Math.round(delay / 1000)}秒后执行`);

      retryTimerRef.current = setTimeout(async () => {
        if (cancelRef.cancelled) return;
        const precise = await tryRefreshCity(weatherLatRef.current, weatherLonRef.current, weatherCityRef.current);
        if (cancelRef.cancelled) return;

        if (precise) {
          console.log("[后台静默更新] ✅ 获取到精确城市名:", precise);
          weatherCityRef.current = precise;
          setWeather(prev => ({ ...prev, city: precise }));
          return; // 成功，停止所有后续重试
        }

        // 失败，安排下一次重试
        scheduleRetry();
      }, delay);
    };

    scheduleRetry();

    return () => {
      cancelRef.cancelled = true;
      if (retryTimerRef.current) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null; }
    };
  }, [weatherReady, weatherUnavailable, locationFallback, retryKey]);

  // ── 诊断：forecast 状态变化时输出日志 ──
  useEffect(() => {
    console.log("[天气浮窗] forecast 状态更新，长度:", forecast.length);
    if (forecast.length === 0) console.log("[天气浮窗] ⚠️ forecast 数据为空！");
    forecast.forEach((day, i) => console.log(`[天气浮窗] day[${i}]:`, day.date, day.desc, day.maxTemp, "°/", day.minTemp, "°"));
  }, [forecast]);

  // ── 诊断：浮窗打开时输出日志 ──
  useEffect(() => {
    if (!showForecast) return;
    console.log("[天气浮窗] 浮窗已渲染, forecast:", forecast.length, "条");
  }, [showForecast, forecast]);

  // ── Wardrobe load ── same source as 数字衣橱 ──
  useEffect(() => {
    setWardrobeLoading(true);
    const local = loadWardrobe();
    setWardrobe(local);
    setWardrobeLoading(false);
  }, []);

  // ── Auto-load latest outfit ONLY if no draft exists ──
  useEffect(() => {
    const draft = loadDraft();
    if (draft && draft.items.length > 0) return;
    if (outfitHistory.length > 0 && outfitHistory[0].items.length > 0) {
      setRecommendedItems(outfitHistory[0].items);
    }
  }, [outfitHistory]);

  // ── Auto-save draft whenever outfit state changes ──
  useEffect(() => {
    saveDraft(recommendedItems, season, scene, outfitStyle);
  }, [recommendedItems, season, scene, outfitStyle]);
  // ── Close wardrobe on outside clicks (except parallel-action buttons) ──
  useEffect(() => {
    if (!isWardrobeOpen) return;
    const handler = (e: MouseEvent) => {
      // Don't close if click is inside the wardrobe panel itself
      if (wardrobeRef.current && wardrobeRef.current.contains(e.target as Node)) return;
      // Don't close on parallel-action buttons (undo/redo/clear/fav/save) — they work alongside wardrobe
      const target = e.target as HTMLElement;
      if (target.closest('[data-keep-wardrobe]')) return;
      // Everything else: close wardrobe first, let the button's own click handler fire afterward
      setIsWardrobeOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isWardrobeOpen]);

  useEffect(() => {
    if (activePanel !== "recommend" && activePanel !== "wardrobe-recommend" && activePanel !== "history") return;
    const h = (e: MouseEvent) => {
      if (activePanel === "history") {
        if (historyRef.current && !historyRef.current.contains(e.target as Node)) setActivePanel("none");
      } else {
        if (recommendRef.current && !recommendRef.current.contains(e.target as Node)) setActivePanel("none");
      }
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [activePanel]);

  // ── Smart recommend：优先调 LLM（真 AI），失败/超时回退旧规则 ──
  useEffect(() => {
    if (activePanel !== "recommend" && activePanel !== "wardrobe-recommend") return;
    if (!weatherReady || wardrobe.length === 0) return;
    const controller = new AbortController();
    setIsRecommending(true);
    const run = async () => {
      try {
        const { items, reason } = await recommendOutfitLLM(wardrobe.filter(Boolean), {
          temp: weather.temp,
          weatherCode: weather.weatherCode ?? 0,
          weatherText: weather.description,
          scene: confirmedRecommendScene,
          preference: confirmedRecommendPreference,
        });
        if (controller.signal.aborted) return;
        const validated = validateOutfitStructure(items, wardrobe.filter(Boolean), weather.temp);
        setCandidateItems(validated.items);
        setRecommendReason(
          validated.adjusted
            ? "已自动整理冲突品类，为你保留一套完整搭配"
            : reason
            ? `AI 搭配 · ${reason}`
            : `为你搭配了 ${validated.items.length} 件`,
        );
      } catch {
        // 回退：旧规则（store.ts recommendOutfit）
        try {
          const outfit = recommendOutfit(wardrobe.filter(Boolean), weather.temp, weather.weatherCode ?? 0);
          if (controller.signal.aborted) return;
          const validated = validateOutfitStructure(outfit, wardrobe.filter(Boolean), weather.temp);
          setCandidateItems(validated.items);
          setRecommendReason(
            validated.items.length > 0
              ? `为你搭配了 ${validated.items.length} 件（规则推荐）`
              : "衣橱空空，先去添加单品吧",
          );
        } catch {
          if (controller.signal.aborted) return;
          setCandidateItems([]);
          setRecommendReason("暂无匹配");
        }
      } finally {
        if (!controller.signal.aborted) setIsRecommending(false);
      }
    };
    run();
    return () => controller.abort();
  }, [activePanel, recommendSeed, weatherReady, wardrobe, confirmedRecommendScene, confirmedRecommendPreference, weather.temp, weather.weatherCode, weather.description]);

  // ── Actions ──
  const togglePanel = (panel: ActivePanel) => {
    if (panel === "wardrobe") { setIsWardrobeOpen(o => !o); return; }
    // History / recommend while wardrobe is open: close wardrobe first, then execute after layout settles
    if (isWardrobeOpen) {
      setIsWardrobeOpen(false);
      requestAnimationFrame(() => {
        if (panel === "recommend") setRecommendSeed(Date.now());
        setActivePanel(p => p === panel ? "none" : panel);
      });
      return;
    }
    setActivePanel(p => p === panel ? "none" : panel);
    if (panel === "recommend") setRecommendSeed(Date.now());
  };

  const handleItemClick = (item: ClothingItem) => {
    setSelectedItem(item);
  };

  const handleToggleOutfit = (item: ClothingItem) => {
    setUndoStack(prev => [...prev, recommendedItems]);
    setRedoStack([]);
    setRecommendedItems(prev => {
      const exists = prev.find(i => i.id === item.id);
      return exists ? prev.filter(i => i.id !== item.id) : [...prev, item];
    });
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    setRedoStack(prev => [...prev, recommendedItems]);
    const prev = undoStack[undoStack.length - 1];
    setUndoStack(s => s.slice(0, -1));
    setRecommendedItems(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    setUndoStack(prev => [...prev, recommendedItems]);
    const next = redoStack[redoStack.length - 1];
    setRedoStack(s => s.slice(0, -1));
    setRecommendedItems(next);
  };

  const handleToggleFavorite = async () => {
    if (savingFavorite) return;
    if (recommendedItems.length === 0) {
      toast({ title: "请先添加穿搭单品", duration: 1000 });
      return;
    }
    setSavingFavorite(true);
    const date = localDateStr(new Date());
    const current = loadFavorites();
    const existing = current.find(favorite => matchesFavorite(favorite, recommendedItems, scene, season));
    const becoming = !existing;
    try {
      const remaining = existing
        ? current.filter(favorite => favoriteRecordKey(favorite) !== favoriteRecordKey(existing))
        : [...current];
      if (becoming) {
        const thumbnail = await generateOutfitThumbnail();
        remaining.unshift({
          date, items: [...recommendedItems], scene: scene || undefined,
          season: season || undefined, thumbnail: thumbnail || "",
          favoritedAt: new Date().toISOString(),
        });
      }
      await saveFavoritesCloud(remaining);
      setFavoriteRecords(remaining);
      toast({ title: hasPendingRecords("favorites") ? "收藏已更新到本机，待同步" : becoming ? "已收藏" : "已取消收藏", duration: 1500 });
    } catch (error: unknown) {
      setFavoriteRecords(loadFavorites());
      toast({ title: "本机收藏已更新，云端待重试", description: error instanceof Error ? error.message : "请检查网络" });
    } finally {
      setSavingFavorite(false);
    }
  };

  const handleClearCanvas = () => {
    if (recommendedItems.length === 0) return;
    setUndoStack(prev => [...prev, recommendedItems]);
    setRedoStack([]);
    setRecommendedItems([]);
    toast({ title: "画布已清空", duration: 1000 });
  };

  const handleApplyRecommend = () => {
    if (candidateItems.length > 0) {
      setUndoStack(prev => [...prev, recommendedItems]);
      setRedoStack([]);
      setRecommendedItems(candidateItems);
      if (confirmedRecommendScene) setScene(confirmedRecommendScene);
      if (confirmedRecommendPreference) setOutfitStyle(confirmedRecommendPreference);
      setActivePanel("none");
      toast({ title: `已应用 ${candidateItems.length} 件搭配`, duration: 1000 });
    }
  };

  const handleRecommendAction = () => {
    if (recommendPreferencesDirty) {
      setConfirmedRecommendScene(recommendScene);
      setConfirmedRecommendPreference(recommendPreference);
    }
    setRecommendSeed(Date.now());
  };

  const handleOpenShare = async () => {
    setActivePanel("none");
    // 弹窗立即出现；穿搭内容未改变时直接复用上一次画布预览。
    setShowShare(true);
    if (shareThumbnail && shareThumbnailKey === shareCanvasKey) {
      setSharePreparing(false);
      return;
    }
    setShareThumbnail("");
    setShareThumbnailKey("");
    setSharePreparing(true);
    // Capture canvas screenshot for share preview (no items grid)
    if (recommendedItems.length > 0) {
      try {
        const thumb = await generateOutfitThumbnail();
        setShareThumbnail(thumb);
        setShareThumbnailKey(shareCanvasKey);
      } catch (error: unknown) {
        console.warn("[TodayOutfit] 分享预览生成失败", error);
        setShareThumbnail("");
      }
    } else {
      setShareThumbnail("");
    }
    setSharePreparing(false);
  };

  const handleSaveOutfit = async () => {
    if (savingOutfit) return;
    if (recommendedItems.length === 0) {
      toast({ title: "请先添加穿搭单品", duration: 1000 });
      return;
    }
    setSavingOutfit(true);
    try {
      const date = localDateStr(new Date());
      const thumbnail = await generateOutfitThumbnail() || undefined;
      const record: OutfitRecord = {
        date, items: [...recommendedItems],
        weather: !weatherReady || weatherLoading || weatherUnavailable ? undefined : { temp: weather.temp, desc: weather.description, icon: weather.icon },
        style: outfitStyle || undefined, season: season || undefined,
        scene: scene || undefined, thumbnail,
      };
      const records = loadOutfits().filter((outfit) => outfit.date !== date);
      await saveOutfits([...records, record]);
      setOutfitHistory([...loadOutfits()].sort((a, b) => b.date.localeCompare(a.date)));
      toast({ title: hasPendingRecords("outfits") ? "已保存到本机，待云端同步" : "穿搭已保存", duration: 1500 });
    } catch (error: unknown) {
      toast({ title: hasPendingRecords("outfits") ? "已保存到本机，联网后自动同步" : "穿搭尚未保存，请重试", description: error instanceof Error ? error.message : "请重试" });
    } finally {
      setSavingOutfit(false);
    }
  };

  const handleHistoryReuse = useCallback((rec: { items: ClothingItem[]; date: string }) => {
    if (rec.items.length === 0) return;
    setUndoStack(prev => [...prev, recommendedItems]);
    setRedoStack([]);
    setRecommendedItems(rec.items);
    setActivePanel("none");
    toast({ title: `已换上 ${rec.date} 的穿搭`, duration: 1000 });
  }, [recommendedItems]);

  const today = new Date();
  const seasonLabel = (() => {
    const m = today.getMonth() + 1;
    if (m >= 3 && m <= 5) return "Spring";
    if (m >= 6 && m <= 8) return "Summer";
    if (m >= 9 && m <= 11) return "Autumn";
    return "Winter";
  })();
  const todayLabel = `${today.getMonth() + 1}月${today.getDate()}日 周${["日","一","二","三","四","五","六"][today.getDay()]}`;

  return (
    <div className="h-[100dvh] app-scroll-surface pb-[calc(4rem+env(safe-area-inset-bottom,0px))] flex flex-col bg-neutral-50/60 overflow-x-hidden">
      {/* ── Top: weather + advice (compact) + 品字形 ── */}
      <div className="shrink-0 px-4 pt-2 pb-1 flex items-center justify-between gap-2">
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="flex items-center gap-1">
            <button
              aria-label="刷新天气"
              onClick={() => { loadWeather(); setRetryKey(k => k + 1); }}
              disabled={weatherLoading}
              className="rounded-full p-1 hover:bg-neutral-200 transition-colors shrink-0 -ml-1"
            >
              <RefreshCw size={14} className={`text-neutral-400 ${weatherLoading ? "animate-spin" : ""}`} />
            </button>
            {weatherLoading ? (
              <>
                <Loader2 size={16} className="animate-spin text-neutral-300" />
                <span className="text-xs text-neutral-400">定位中…</span>
              </>
            ) : weatherUnavailable ? (
              <button onClick={() => void loadWeather()} className="text-xs text-neutral-500">天气暂不可用，点击重试</button>
            ) : (
              <button
                onClick={() => setShowForecast(v => !v)}
                className="flex items-center gap-1.5 -ml-0.5 rounded-lg px-1 py-0.5 hover:bg-neutral-100 active:bg-neutral-200 transition-colors cursor-pointer shrink-0"
              >
                <span className="text-base">{weather.icon}</span>
                <span className="text-sm font-semibold">{Math.round(weather.temp)}°C</span>
                <span className="text-xs text-neutral-400 hidden sm:inline">{weather.description}</span>
                <span className="text-[10px] text-neutral-400 truncate">{weather.city}</span>
              </button>
            )}
          </div>
          {weatherAdvice && !weatherLoading && (
            <div className="flex items-center gap-2 pl-0.5 pt-0.5">
              <span className="text-[13px] font-medium text-neutral-400 italic shrink-0 leading-tight">{seasonLabel}</span>
              <p className="text-[11px] text-neutral-500 leading-snug">{weatherAdvice}</p>
            </div>
          )}
        </div>
        <div className="shrink-0">
          {/* 品字形：日期 + 场景/风格 */}
          <div className="rounded-xl border border-[#E8E2D8]">
            <div className="px-2.5 py-0.5 text-center border-b border-[#E8E2D8]">
              <span className="text-[11px] text-neutral-500">{todayLabel}</span>
            </div>
            <div className="flex divide-x divide-[#E8E2D8]">
              <div className="w-[64px] h-[36px] flex items-center justify-center">
                <DropdownMenu
                  value={scene}
                  onChange={(v) => setScene(v)}
                  placeholder="场景"
                  direction="auto"
                  triggerClassName="text-[11px] text-neutral-500 outline-none cursor-pointer leading-none min-h-0 w-full h-full flex items-center justify-center"
                  items={allScenes.map(s => ({ value: s, label: s }))}
                  customActions={[
                    { value: "__custom__", label: "+ 自定义场景", onClick: () => {
                      const s2 = prompt("输入自定义场景（1-4个汉字）");
                      if (s2 && s2.trim()) {
                        const trimmed = s2.trim();
                        const all = getAllScenes();
                        if (!all.some(x => x.toLowerCase() === trimmed.toLowerCase())) {
                          const next = [...loadCustomScenes(), trimmed];
                          saveCustomScenes(next);
                          setCustomScenes(next);
                          setScene(trimmed);
                        }
                      }
                    }},
                    ...(customScenes.length > 0 ? [{ value: "__delete__", label: "− 删除场景", onClick: () => {
                      const del = prompt("输入要删除的场景名");
                      if (del && del.trim()) {
                        const customs = loadCustomScenes();
                        const filtered = customs.filter(s => s !== del.trim());
                        saveCustomScenes(filtered);
                        setCustomScenes(filtered);
                        if (scene === del.trim()) setScene("");
                      }
                    }}] : []),
                  ]}
                />
              </div>
              <div className="w-[64px] h-[36px] flex items-center justify-center">
                <DropdownMenu
                  value={outfitStyle}
                  onChange={(v) => setOutfitStyle(v)}
                  placeholder="风格"
                  direction="auto"
                  triggerClassName="text-[11px] text-neutral-500 outline-none cursor-pointer leading-none min-h-0 w-full h-full flex items-center justify-center"
                  items={allStyles.map(s => ({ value: s, label: s }))}
                  customActions={[
                    { value: "__custom__", label: "+ 自定义风格", onClick: () => {
                      const s2 = prompt("输入自定义风格（1-4个汉字）");
                      if (s2 && s2.trim()) {
                        const trimmed = s2.trim();
                        const all = getAllStyles();
                        if (!all.some(x => x.toLowerCase() === trimmed.toLowerCase())) {
                          const next = [...loadCustomStyles(), trimmed];
                          saveCustomStyles(next);
                          setCustomStyles(next);
                          setOutfitStyle(trimmed);
                        }
                      }
                    }},
                    ...(customStyles.length > 0 ? [{ value: "__delete__", label: "− 删除风格", onClick: () => {
                      const del = prompt("输入要删除的风格名");
                      if (del && del.trim()) {
                        const filtered = loadCustomStyles().filter(s => s !== del.trim());
                        saveCustomStyles(filtered);
                        setCustomStyles(filtered);
                        if (outfitStyle === del.trim()) setOutfitStyle("");
                      }
                    }}] : []),
                  ]}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className={`transition-all duration-300 ease-out min-h-0 relative overflow-hidden pl-2 pb-0 pr-[66px] ${displayItems.length === 0 ? "pt-2" : "-mt-1.5 pt-0"} ${isWardrobeOpen || showRecommend ? "flex-[5]" : "flex-1"}`} ref={canvasRef}>
        <OutfitCanvas items={displayItems} onItemClick={handleItemClick} />

        {/* Action buttons — right side, centered in gap */}
        {(() => { const iconS = isWardrobeOpen || showRecommend ? 17 : 20; return (
        <div
          className="absolute right-[12px] z-10 flex flex-col gap-3"
          style={{ top: '0.5rem', bottom: '0.5rem', justifyContent: 'center' }}
        >
          <button aria-label="选择衣物" data-keep-wardrobe onClick={() => togglePanel("wardrobe")} className={`min-h-0 w-[40px] h-[40px] rounded-full flex items-center justify-center transition-all ${showWardrobe ? "bg-neutral-200 text-neutral-600" : "bg-white text-neutral-400 border border-neutral-200 shadow-sm"}`}>
            <HangerIcon size={iconS} />
          </button>
          <button aria-label="历史搭配" onClick={() => togglePanel("history")} className={`min-h-0 w-[40px] h-[40px] rounded-full flex items-center justify-center transition-all ${activePanel === "history" ? "bg-neutral-200 text-neutral-600" : "bg-white text-neutral-400 border border-neutral-200 shadow-sm"}`}>
            <HistoryIcon size={iconS} />
          </button>
          <button aria-label="智能推荐" onClick={() => togglePanel("recommend")} className={`min-h-0 w-[40px] h-[40px] rounded-full flex items-center justify-center transition-all ${showRecommend ? "bg-neutral-200 text-neutral-600" : "bg-white text-neutral-400 border border-neutral-200 shadow-sm"}`}>
            <Sparkles size={iconS} />
          </button>
          <button aria-label="撤销搭配调整" data-keep-wardrobe onClick={handleUndo} className={`min-h-0 w-[40px] h-[40px] rounded-full flex items-center justify-center transition-all ${undoStack.length === 0 ? "bg-white text-neutral-300 border border-neutral-100 shadow-sm" : "bg-white text-neutral-400 border border-neutral-200 shadow-sm hover:bg-neutral-200"}`} disabled={undoStack.length === 0}>
            <Undo2 size={iconS} />
          </button>
          <button aria-label="重做搭配调整" data-keep-wardrobe onClick={handleRedo} className={`min-h-0 w-[40px] h-[40px] rounded-full flex items-center justify-center transition-all ${redoStack.length === 0 ? "bg-white text-neutral-300 border border-neutral-100 shadow-sm" : "bg-white text-neutral-400 border border-neutral-200 shadow-sm hover:bg-neutral-200"}`} disabled={redoStack.length === 0}>
            <Redo2 size={iconS} />
          </button>
          <button disabled={savingFavorite} aria-label="收藏搭配" data-keep-wardrobe onClick={handleToggleFavorite} className={`min-h-0 w-[40px] h-[40px] rounded-full flex items-center justify-center transition-all ${isFavorited ? "bg-red-50 text-red-400 border border-red-200 shadow-sm" : "bg-white text-neutral-400 border border-neutral-200 shadow-sm hover:bg-neutral-200"}`}>
            <Heart size={iconS} fill={isFavorited ? "currentColor" : "none"} />
          </button>
          <button aria-label="清空搭配" data-keep-wardrobe onClick={handleClearCanvas} className={`min-h-0 w-[40px] h-[40px] rounded-full flex items-center justify-center transition-all ${recommendedItems.length === 0 ? "bg-white text-neutral-300 border border-neutral-100 shadow-sm" : "bg-white text-neutral-400 border border-neutral-200 shadow-sm hover:bg-neutral-200"}`} disabled={recommendedItems.length === 0}>
            <Trash2 size={iconS} />
          </button>
          <button disabled={savingOutfit} aria-label="保存穿搭" data-keep-wardrobe onClick={handleSaveOutfit} className="min-h-0 w-[40px] h-[40px] rounded-full bg-white flex items-center justify-center text-neutral-400 border border-neutral-200 shadow-sm hover:bg-neutral-200 transition-colors">
            <CheckSquare size={iconS} />
          </button>
          <button aria-label="分享穿搭" onClick={handleOpenShare} className="min-h-0 w-[40px] h-[40px] rounded-full bg-white flex items-center justify-center text-neutral-400 border border-neutral-200 shadow-sm hover:bg-neutral-200 transition-colors">
            <Share2 size={iconS} />
          </button>
        </div>
        ); })() }

        {/* History panel */}
        {activePanel === "history" && outfitHistory.length > 0 && (
          <div ref={historyRef} className="absolute right-14 left-3 top-1/2 -translate-y-1/2 z-10 animate-fade-in bg-white rounded-xl shadow-xl border border-neutral-100 p-3 max-h-[60vh] overflow-y-auto">
            <h3 className="text-xs font-semibold mb-2">穿搭记录</h3>
            <div className="grid grid-cols-3 gap-1.5">
              {outfitHistory.slice(0, 6).map(rec => {
                return (
                  <button key={rec.date} onClick={() => handleHistoryReuse(rec)} className="rounded-lg bg-neutral-50 p-1.5 hover:bg-neutral-100 text-left">
                    <div className="aspect-square rounded-md bg-neutral-100 overflow-hidden mb-1 flex items-center justify-center">
                      {rec.thumbnail ? (
                        <CachedImage src={rec.thumbnail} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className={`w-full h-full grid gap-px ${rec.items.length <= 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                          {rec.items.map((item, i) => (
                            <div key={i} className="bg-neutral-200/50 flex items-center justify-center overflow-hidden">
                              {item.imageUrl ? (
                                <CachedImage src={item.imageUrl} alt="" className="w-full h-full object-cover" />
                              ) : (
                                <span className="text-[8px] text-neutral-400">{item.category}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <p className="text-[9px] truncate">{rec.date.slice(5)}</p>
                    {rec.weather && <p className="text-[8px] text-neutral-400">{rec.weather.icon}{rec.weather.temp}°</p>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ── Bottom: integrated smart recommendation slide ── */}
      <RecommendPanel
        ref={recommendRef}
        open={showRecommend}
        scenes={allScenes}
        styles={allStyles}
        selectedScene={recommendScene}
        selectedStyle={recommendPreference}
        onSceneChange={setRecommendScene}
        onStyleChange={setRecommendPreference}
        loading={isRecommending}
        items={candidateItems}
        preferencesDirty={recommendPreferencesDirty}
        onRecommend={handleRecommendAction}
        onApply={handleApplyRecommend}
        onClose={() => setActivePanel("none")}
      />

      {/* ── Bottom: wardrobe slide ── */}
      <div ref={wardrobeRef} className={`transition-all duration-300 ease-out border-t border-neutral-100 flex flex-col bg-neutral-50 overflow-hidden ${isWardrobeOpen ? "flex-[3] max-h-[35vh] opacity-100" : "flex-[0] max-h-0 opacity-0 border-transparent"}`}>
        <div className="flex gap-1 px-3 py-2 overflow-x-auto shrink-0">
          <button
            onClick={() => setWardrobeCategory("全部")}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${wardrobeCategory === "全部" ? "bg-neutral-900 text-white" : "bg-white text-neutral-500 border border-neutral-200"}`}
          >全部</button>
          {WARDROBE_CATEGORIES.map(cat => (
            <button
              key={cat}
              onClick={() => setWardrobeCategory(cat)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${wardrobeCategory === cat ? "bg-neutral-900 text-white" : "bg-white text-neutral-500 border border-neutral-200"}`}
            >{cat}</button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto px-2 pb-2 wardrobe-scroll">
          {wardrobeLoading ? (
            <div className="flex items-center justify-center w-full"><Loader2 size={24} className="animate-spin text-neutral-300" /></div>
          ) : filteredWardrobe.length === 0 ? (
            <div className="flex items-center justify-center w-full"><span className="text-xs text-neutral-300">暂无衣物</span></div>
          ) : (
            <div className="grid grid-cols-5 gap-2 w-full">
              {filteredWardrobe.map(item => {
                const isActive = activeItemIds.has(item.id);
                return (
                  <button
                    key={item.id}
                    onClick={() => handleToggleOutfit(item)}
                    className={`relative aspect-square overflow-hidden transition-all duration-200 ${isActive ? "brightness-95 scale-95 shadow-[0_0_0_1.5px_rgba(0,0,0,0.12)] rounded-lg" : "hover:scale-105 rounded-lg"}`}
                  >
                    {item.imageUrl ? (
                      <CachedImage src={item.imageUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-neutral-100 text-[11px] text-neutral-400">{item.name || item.category}</div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Forecast overlay */}
      {showForecast && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[18vh] bg-black/20 animate-fade-in"
          onClick={() => setShowForecast(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl w-[85vw] max-w-sm max-h-[60vh] overflow-hidden animate-fade-in"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 pt-4 pb-3 border-b border-neutral-100 flex items-center justify-between">
              <span className="text-sm font-semibold text-neutral-800">未来5天天气</span>
              <button onClick={() => setShowForecast(false)} className="rounded-full p-1 hover:bg-neutral-100 text-neutral-400">
                <X size={16} />
              </button>
            </div>
            <div className="overflow-y-auto max-h-[48vh] px-5 py-2">
              {forecast.length === 0 ? (
                <p className="text-xs text-neutral-400 text-center py-6">暂无天气预报数据</p>
              ) : (
                forecast.map((day) => {
                  const d = new Date(day.date + "T00:00:00");
                  const isToday = day.date === localDateStr(new Date());
                  const label = `${d.getMonth() + 1}月${d.getDate()}日 周${["日","一","二","三","四","五","六"][d.getDay()]}`;
                  return (
                    <div
                      key={day.date}
                      className={`flex items-center gap-3 py-2.5 border-b border-neutral-50 last:border-0 ${
                        isToday ? "bg-primary/5 -mx-5 px-5 rounded-lg" : ""
                      }`}
                    >
                      <span className={`text-sm min-w-[5.5rem] ${isToday ? "font-semibold text-neutral-800" : "text-neutral-500"}`}>
                        {label}
                        {isToday && <span className="ml-1 text-[10px] text-primary font-normal">今天</span>}
                      </span>
                      <span className="text-base">{day.icon}</span>
                      <span className="text-xs text-neutral-500 min-w-[3.5rem]">{day.desc}</span>
                      <span className="ml-auto text-xs text-neutral-600 tabular-nums">
                        <span className="text-neutral-400">{day.minTemp}°</span>
                        <span className="mx-1 text-neutral-300">~</span>
                        <span className="font-medium">{day.maxTemp}°</span>
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      <FlatLaySharePoster
        open={showShare}
        onClose={() => setShowShare(false)}
        thumbnail={shareThumbnail}
        contentKey={shareThumbnailKey}
        preparing={sharePreparing}
        weather={!weatherReady || weatherLoading || weatherUnavailable ? undefined : { temp: weather.temp, desc: weather.description, icon: weather.icon }}
        scene={scene}
        outfitStyle={outfitStyle}
        season={season}
      />

      {selectedItem && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30 backdrop-blur-sm" onClick={() => setSelectedItem(null)}>
          <div className="bg-white rounded-xl p-4 w-[85vw] max-w-xs animate-fade-in relative" onClick={e => e.stopPropagation()}>
            <button onClick={() => setSelectedItem(null)} className="absolute top-2 right-2"><X size={16} /></button>
            <div className="aspect-square rounded-lg overflow-hidden bg-neutral-50 mb-3">
              <CachedImage src={selectedItem.imageUrl} alt="" className="w-full h-full object-contain" />
            </div>
            <p className="text-sm font-semibold">{selectedItem.name || selectedItem.category}</p>
            {selectedItem.price ? <p className="text-sm text-neutral-500">¥{selectedItem.price}</p> : null}
          </div>
        </div>
      )}
    </div>
  );
}
