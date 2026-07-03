import { useRef, useState, useCallback, useEffect } from "react";
import { X, Share2, Download, RefreshCw } from "lucide-react";
import { toPng } from "html-to-image";
import { loadProfile } from "@/lib/store";

interface FlatLaySharePosterProps {
  open: boolean;
  onClose: () => void;
  thumbnail?: string;
  weather?: { temp: number; desc: string; icon: string };
  scene?: string;
  season?: string;
}

/** blob:// URL → data: URL */
async function blobUrlToDataUrl(blobUrl: string): Promise<string> {
  const resp = await fetch(blobUrl);
  const blob = await resp.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/** 等待所有 img 加载完成 */
async function waitAllImages(el: HTMLElement, ms = 5000): Promise<void> {
  const imgs = el.querySelectorAll<HTMLImageElement>("img");
  await Promise.all(
    Array.from(imgs).map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) return resolve();
          const done = () => resolve();
          const t = setTimeout(done, ms);
          img.addEventListener("load", () => { clearTimeout(t); done(); }, { once: true });
          img.addEventListener("error", () => { clearTimeout(t); done(); }, { once: true });
        })
    )
  );
}

/** 修复所有 blob:// 为 data: URL，返回还原函数 */
async function fixBlobs(el: HTMLElement): Promise<() => void> {
  const imgs = el.querySelectorAll<HTMLImageElement>("img");
  const rollback: [HTMLImageElement, string][] = [];
  for (const img of imgs) {
    if (img.src.startsWith("blob:")) {
      try {
        const dataUrl = await blobUrlToDataUrl(img.src);
        rollback.push([img, img.src]);
        img.src = dataUrl;
      } catch {}
    }
  }
  return () => rollback.forEach(([img, orig]) => { img.src = orig; });
}

export default function FlatLaySharePoster({
  open,
  onClose,
  thumbnail,
  weather,
  scene,
  season,
}: FlatLaySharePosterProps) {
  const posterRef = useRef<HTMLDivElement>(null);
  const [generating, setGenerating] = useState(false);
  const [imageUrl, setImageUrl] = useState<string>("");
  const [retryCount, setRetryCount] = useState(0);
  const profile = loadProfile();

  const today = new Date();
  const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
  const dateStr = `${today.getFullYear()}/${today.getMonth() + 1}/${today.getDate()}`;
  const dayStr = `周${weekdays[today.getDay()]}`;

  const generateImage = useCallback(async () => {
    if (!posterRef.current || generating) return;
    setGenerating(true);
    try {
      // 关键：等待所有图片加载完成再截图
      await waitAllImages(posterRef.current);
      // 修复 blob:// → data: URL
      const restore = await fixBlobs(posterRef.current);
      try {
        await new Promise((r) => setTimeout(r, 100));
        const dataUrl = await toPng(posterRef.current, {
          backgroundColor: "#ffffff",
          pixelRatio: 2,
          skipFonts: true,
          filter: (node: Node) => {
            const el3 = node as HTMLElement;
            const skipHosts = ["translate", ".gstatic.com", "google"];
            if (el3.tagName === "LINK" && (el3 as HTMLLinkElement).href && skipHosts.some(h => (el3 as HTMLLinkElement).href.includes(h))) return false;
            if (el3.tagName === "IMG" && (el3 as HTMLImageElement).src && skipHosts.some(h => (el3 as HTMLImageElement).src.includes(h))) return false;
            return true;
          },
        });
        setImageUrl(dataUrl);
      } finally {
        restore();
      }
    } catch (e) {
      console.error("[SharePoster] 截图失败:", e);
    } finally {
      setGenerating(false);
    }
  }, [generating]);

  useEffect(() => {
    if (open) {
      setImageUrl("");
      setRetryCount(0);
      let cancelled = false;
      let attempts = 0;
      const maxAttempts = 3;

      const tryGenerate = async () => {
        if (cancelled) return;
        attempts++;
        console.log("[SharePoster] 第" + attempts + "次尝试");

        // 等待 DOM 渲染
        await new Promise(r => setTimeout(r, 600));
        if (cancelled) return;

        // 检查画布是否就绪
        const imgs = posterRef.current?.querySelectorAll?.("img");
        const items = posterRef.current?.querySelectorAll?.("[data-outfit-item]") || [];
        const itemCount = items.length || posterRef.current?.children.length || 0;
        const imgCount = imgs?.length || 0;
        const imgReady = !imgs || imgs.length === 0 ? true : Array.from(imgs).every(i => i.complete && i.naturalWidth > 0);
        const ready = itemCount > 0 && imgReady;
        console.log("[SharePoster] 画布就绪：" + (ready ? "是" : "否") + "，衣物数量：" + itemCount + "，图片就绪：" + imgReady);

        if (!ready && attempts < maxAttempts) {
          console.log("[SharePoster] 未就绪，500ms 后重试");
          setTimeout(tryGenerate, 500);
          return;
        }

        console.log("[SharePoster] 画布就绪，开始截图");
        await generateImage();
        if (!cancelled) console.log("[SharePoster] 截图完成");
      };

      tryGenerate();
      return () => { cancelled = true; };
    }
  }, [open, retryCount]);

  const dataUrlToBlob = (url: string): Promise<Blob> =>
    fetch(url).then((r) => r.blob());

  const handleShare = async () => {
    if (!imageUrl) {
      alert("海报生成中，请稍后再试");
      return;
    }
    try {
      const blob = await dataUrlToBlob(imageUrl);
      const file = new File([blob], "今日穿搭.png", { type: "image/png" });
      const shareData: ShareData = {
        files: [file],
        text: "what2wear｜穿什么呀 · 每一件衣服都值得记录",
      };
      if (navigator.canShare && navigator.canShare(shareData)) {
        await navigator.share(shareData);
      } else {
        handleSave();
      }
    } catch (e: any) {
      if (e?.name !== "AbortError") {
        console.error("Share failed:", e);
        handleSave();
      }
    }
  };

  const handleSave = async () => {
    if (!imageUrl) {
      alert("海报生成中，请稍后再试");
      return;
    }
    try {
      const blob = await dataUrlToBlob(imageUrl);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `今日穿搭_${dateStr.replace(/\//g, "-")}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("Save failed:", e);
      alert("保存失败，请重试");
    }
  };

  if (!open) return null;

  const fangsong = { fontFamily: "'FangSong', '仿宋', 'STFangsong', 'Noto Serif SC', serif" };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-foreground/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-[88vw] max-w-md animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ═══════ Poster Card ═══════ */}
        <div
          ref={posterRef}
          className="rounded-3xl overflow-hidden bg-white shadow-xl"
          style={{ padding: "20px 20px 16px" }}
        >
          {/* ═══ Top row ═══ */}
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full overflow-hidden border border-[#E0E0E0] bg-neutral-100 shrink-0">
                {profile.avatarUrl ? (
                  <img src={profile.avatarUrl} alt="" className="w-full h-full object-cover" crossOrigin="anonymous" />
                ) : (
                  <svg width="36" height="36" viewBox="0 0 100 100" fill="none">
                    <circle cx="50" cy="50" r="48" fill="none" stroke="#CCC" strokeWidth="1.2" />
                    <ellipse cx="34" cy="8" rx="10" ry="18" fill="none" stroke="#CCC" strokeWidth="1.2" />
                    <ellipse cx="66" cy="8" rx="10" ry="18" fill="none" stroke="#CCC" strokeWidth="1.2" />
                    <ellipse cx="50" cy="40" rx="24" ry="22" fill="none" stroke="#CCC" strokeWidth="1.2" />
                    <circle cx="42" cy="37" r="3.5" fill="#CCC" />
                    <circle cx="58" cy="37" r="3.5" fill="#CCC" />
                    <path d="M44 49 Q50 53 56 49" stroke="#CCC" strokeWidth="1" fill="none" />
                    <ellipse cx="50" cy="70" rx="16" ry="12" fill="none" stroke="#CCC" strokeWidth="1.2" />
                  </svg>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-[#222] truncate max-w-[120px]" style={{ ...fangsong, lineHeight: 1.2 }}>
                  {profile.name || "小衣橱"}
                </p>
                <p className="text-[10px] text-[#999] truncate max-w-[120px] mt-1" style={{ ...fangsong, lineHeight: 1.2 }}>
                  {profile.bio || "每一件衣服都值得记录"}
                </p>
              </div>
            </div>
            <div className="text-right shrink-0 flex flex-col gap-1">
              <p className="text-[15px] font-bold text-[#222]" style={{ ...fangsong, lineHeight: 1.2 }}>今日穿搭</p>
              <p className="text-[10px] text-[#999]" style={{ ...fangsong, lineHeight: 1.2 }}>
                {dateStr} {dayStr}{season ? ` · ${season}` : ""}
              </p>
            </div>
          </div>

          {/* ═══ Outfit image ═══ */}
          {thumbnail ? (
            <div className="mb-3 rounded-2xl bg-[#FAFAFA] p-2 flex items-center justify-center">
              <img
                src={thumbnail}
                alt="穿搭"
                crossOrigin="anonymous"
                className="w-full h-auto rounded-xl"
                style={{ maxHeight: "52vh", objectFit: "contain" }}
              />
            </div>
          ) : (
            <div className="mb-3 rounded-2xl bg-[#FAFAFA] h-40 flex flex-col items-center justify-center gap-2">
              <p className="text-xs text-muted-foreground">暂无穿搭图</p>
              {generating && (
                <span className="text-[10px] text-neutral-400">生成中…</span>
              )}
            </div>
          )}

          {/* ═══ Weather ═══ */}
          {weather && (
            <div className="text-center mb-2">
              <span className="text-xs text-[#888]" style={fangsong}>
                {weather.icon} {weather.temp}°C{weather.desc ? ` · ${weather.desc}` : ""}{scene ? ` · ${scene}` : ""}
              </span>
            </div>
          )}

          {/* ═══ Footer ═══ */}
          <div className="text-center border-t border-[#F0F0F0] pt-2.5">
            <p className="text-[10px] text-[#bbb]" style={fangsong}>
              what2wear · 每一件衣服都值得记录
            </p>
          </div>
        </div>

        {/* ═══════ Action buttons ═══════ */}
        <div className="mt-4 flex justify-center gap-4">
          {!imageUrl && !generating && (
            <button
              onClick={() => setRetryCount(c => c + 1)}
              className="flex flex-col items-center gap-1 text-foreground transition-transform active:scale-95"
            >
              <div className="w-12 h-12 rounded-full bg-white shadow-md flex items-center justify-center">
                <RefreshCw size={20} className="text-primary" />
              </div>
              <span className="text-[10px] text-muted-foreground">重试生成</span>
            </button>
          )}
          <button
            onClick={handleShare}
            disabled={generating || !imageUrl}
            className="flex flex-col items-center gap-1 text-foreground transition-transform active:scale-95 disabled:opacity-40"
          >
            <div className="w-12 h-12 rounded-full bg-white shadow-md flex items-center justify-center">
              {generating ? (
                <svg className="animate-spin h-5 w-5 text-primary" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : (
                <Share2 size={20} className="text-primary" />
              )}
            </div>
            <span className="text-[10px] text-muted-foreground">分享</span>
          </button>

          <button
            onClick={handleSave}
            disabled={generating || !imageUrl}
            className="flex flex-col items-center gap-1 text-foreground transition-transform active:scale-95 disabled:opacity-40"
          >
            <div className="w-12 h-12 rounded-full bg-white shadow-md flex items-center justify-center">
              <Download size={20} className="text-primary" />
            </div>
            <span className="text-[10px] text-muted-foreground">保存</span>
          </button>
        </div>

        {/* ═══════ Close ═══════ */}
        <button
          onClick={onClose}
          className="absolute -top-2 -right-2 w-8 h-8 rounded-full bg-white shadow-md flex items-center justify-center text-muted-foreground hover:bg-neutral-50 transition-colors"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
