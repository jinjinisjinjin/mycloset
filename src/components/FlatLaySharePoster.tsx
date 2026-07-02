import { useRef, useState, useCallback, useEffect } from "react";
import { X, Share2, Download } from "lucide-react";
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
  const profile = loadProfile();

  // ── dates ──
  const today = new Date();
  const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
  const dateStr = `${today.getFullYear()}/${today.getMonth() + 1}/${today.getDate()}`;
  const dayStr = `周${weekdays[today.getDay()]}`;

  // ── generate poster image ──
  const generateImage = useCallback(async () => {
    if (!posterRef.current || generating) return;
    setGenerating(true);
    try {
      await new Promise((r) => setTimeout(r, 200));
      const dataUrl = await toPng(posterRef.current, {
        backgroundColor: "#ffffff",
        pixelRatio: 2,
      });
      setImageUrl(dataUrl);
    } catch (e) {
      console.error("Poster generation failed:", e);
    } finally {
      setGenerating(false);
    }
  }, [generating]);

  useEffect(() => {
    if (open) {
      setImageUrl("");
      // Wait for render then generate
      const t = setTimeout(generateImage, 400);
      return () => clearTimeout(t);
    }
  }, [open]);

  // ── convert dataURL → Blob ──
  const dataUrlToBlob = (url: string): Promise<Blob> =>
    fetch(url).then((r) => r.blob());

  // ── native share ──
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
        // Fallback: download
        handleSave();
      }
    } catch (e: any) {
      // User cancelled share — not an error
      if (e?.name !== "AbortError") {
        console.error("Share failed:", e);
        // Fallback to save
        handleSave();
      }
    }
  };

  // ── save to album ──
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

  // ── Font style ──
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
          {/* ═══ Top row: user info (left) + title (right) ═══ */}
          <div className="flex items-center justify-between mb-4">
            {/* Left: avatar + name + bio */}
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full overflow-hidden border border-[#E0E0E0] bg-neutral-100 shrink-0">
                {profile.avatarUrl ? (
                  <img src={profile.avatarUrl} alt="" className="w-full h-full object-cover" />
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
                <p
                  className="text-[13px] font-bold text-[#222] truncate max-w-[120px]"
                  style={{ ...fangsong, lineHeight: 1.2 }}
                >
                  {profile.name || "小衣橱"}
                </p>
                <p
                  className="text-[10px] text-[#999] truncate max-w-[120px] mt-1"
                  style={{ ...fangsong, lineHeight: 1.2 }}
                >
                  {profile.bio || "每一件衣服都值得记录"}
                </p>
              </div>
            </div>

            {/* Right: title + date */}
            <div className="text-right shrink-0 flex flex-col gap-1">
              <p
                className="text-[15px] font-bold text-[#222]"
                style={{ ...fangsong, lineHeight: 1.2 }}
              >
                今日穿搭
              </p>
              <p
                className="text-[10px] text-[#999]"
                style={{ ...fangsong, lineHeight: 1.2 }}
              >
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
                className="w-full h-auto rounded-xl"
                style={{ maxHeight: "52vh", objectFit: "contain" }}
              />
            </div>
          ) : (
            <div className="mb-3 rounded-2xl bg-[#FAFAFA] h-40 flex items-center justify-center">
              <p className="text-xs text-muted-foreground">暂无穿搭图</p>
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
          <button
            onClick={handleShare}
            disabled={generating}
            className="flex flex-col items-center gap-1 text-foreground transition-transform active:scale-95"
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
            disabled={generating}
            className="flex flex-col items-center gap-1 text-foreground transition-transform active:scale-95"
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
