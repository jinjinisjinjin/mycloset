import CachedImage from "@/components/CachedImage";
import { useRef, useState, useCallback, useEffect } from "react";
import { X, Share2, Download, RefreshCw } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Media } from "@capacitor-community/media";
import { loadProfile } from "@/lib/store";
import { loadImageFromDataUrl } from "@/lib/thumbnail";
import { resolveImageSrc } from "@/lib/imageCache";
import { toast } from "@/hooks/use-toast";

interface FlatLaySharePosterProps {
  open: boolean;
  onClose: () => void;
  thumbnail?: string;
  contentKey?: string;
  preparing?: boolean;
  weather?: { temp: number; desc: string; icon: string };
  scene?: string;
  outfitStyle?: string;
  season?: string;
}

/** 所有图片（blob:// + http://）强制转 Base64 → 见 @/lib/thumbnail.ts */

export default function FlatLaySharePoster({
  open,
  onClose,
  thumbnail,
  contentKey = "",
  preparing = false,
  weather,
  scene,
  outfitStyle,
  season,
}: FlatLaySharePosterProps) {
  const posterRef = useRef<HTMLDivElement>(null);
  const [generating, setGenerating] = useState(false);
  const generatingRef = useRef(false);
  const [imageUrl, setImageUrl] = useState<string>("");
  const [retryCount, setRetryCount] = useState(0);
  const generatedSignatureRef = useRef("");
  const profile = loadProfile();

  const today = new Date();
  const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
  const dateStr = `${today.getFullYear()}/${today.getMonth() + 1}/${today.getDate()}`;
  const dayStr = `周${weekdays[today.getDay()]}`;
  const posterSignature = JSON.stringify([
    contentKey,
    weather?.temp,
    weather?.desc,
    weather?.icon,
    scene,
    outfitStyle,
    season,
    dateStr,
    profile.name,
    profile.bio,
    profile.avatarUrl,
  ]);

  const generateImage = useCallback(async () => {
    if (!posterRef.current || generatingRef.current) return;
    generatingRef.current = true;
    setGenerating(true);
    try {
      if (!thumbnail) throw new Error("穿搭预览尚未就绪");
      const width = posterRef.current.clientWidth || 360;
      const image = await loadImageFromDataUrl(thumbnail);
      const imageHeight = Math.min(width - 40, window.innerHeight * 0.5);
      const height = imageHeight + 150;
      const canvas = document.createElement("canvas");
      canvas.width = width * 2;
      canvas.height = height * 2;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("无法生成海报");
      context.scale(2, 2);
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      if (profile.avatarUrl) {
        const avatar = await loadImageFromDataUrl(await resolveImageSrc(profile.avatarUrl));
        context.save();
        context.beginPath();
        context.arc(38, 38, 18, 0, Math.PI * 2);
        context.clip();
        const side = Math.min(avatar.width, avatar.height);
        context.drawImage(avatar, (avatar.width - side) / 2, (avatar.height - side) / 2,
          side, side, 20, 20, 36, 36);
        context.restore();
      }
      context.fillStyle = "#222222";
      context.font = "bold 13px serif";
      context.fillText(profile.name || "小衣橱", 66, 34, 120);
      context.fillStyle = "#999999";
      context.font = "10px serif";
      context.fillText(profile.bio || "每一件衣服都值得记录", 66, 51, 120);
      context.fillStyle = "#222222";
      context.font = "bold 15px serif";
      context.textAlign = "right";
      context.fillText("今日穿搭", width - 20, 34);
      context.fillStyle = "#999999";
      context.font = "10px serif";
      context.fillText(`${dateStr} ${dayStr}${season ? " · " + season : ""}`, width - 20, 51);
      const scale = Math.min((width - 40) / image.width, imageHeight / image.height);
      const drawWidth = image.width * scale;
      const drawHeight = image.height * scale;
      context.drawImage(image, (width - drawWidth) / 2, 75 + (imageHeight - drawHeight) / 2, drawWidth, drawHeight);
      context.textAlign = "center";
      context.fillStyle = "#888888";
      context.font = "12px serif";
      const weatherText = weather ? `${weather.icon} ${weather.temp}°C · ${weather.desc || ""}` : "";
      context.fillText([weatherText, scene, outfitStyle].filter(Boolean).join(" · "), width / 2, height - 42, width - 40);
      context.fillStyle = "#aaaaaa";
      context.font = "10px serif";
      context.fillText("穿什么呀 · 记录我的穿搭", width / 2, height - 18);
      setImageUrl(canvas.toDataURL("image/png"));
      generatedSignatureRef.current = posterSignature;
    } catch (e) {
      console.error("[SharePoster] 截图失败:", e);
    } finally {
      generatingRef.current = false;
      setGenerating(false);
    }
  }, [posterSignature]);

  useEffect(() => {
    if (open) {
      // 外层画布预览尚未生成时只展示进度，不要把“暂无穿搭图”提前截进海报。
      if (!thumbnail) return;
      // 海报所含信息完全一致时复用上一次结果，关闭再打开无需重新截图。
      if (imageUrl && generatedSignatureRef.current === posterSignature) return;
      setImageUrl("");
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
  }, [open, retryCount, thumbnail, posterSignature, imageUrl, generateImage]);

  /** 将 dataUrl 写入原生缓存目录，返回可被 Share/Media 使用的文件 URI */
  const saveImageToCache = async (dataUrl: string): Promise<string> => {
    const base64 = dataUrl.split(",")[1];
    // 用英文文件名，避免部分 Android 机型对中文/特殊字符文件名敏感导致保存失败
    const fileName = `outfit_${Date.now()}.png`;
    const result = await Filesystem.writeFile({
      path: fileName,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
    return result.uri;
  };

  const handleShare = async () => {
    if (!imageUrl) {
      alert("海报生成中，请稍后再试");
      return;
    }
    try {
      const uri = await saveImageToCache(imageUrl);
      // @capacitor/share 的 files 必须是 file:// 路径的字符串数组，不能传对象
      await Share.share({
        files: [uri],
        text: "what2wear｜穿什么呀 · 每一件衣服都值得记录",
        dialogTitle: "分享今日穿搭",
      });
    } catch (error: unknown) {
      const aborted = (error instanceof DOMException && error.name === "AbortError") ||
        (error instanceof Error && /share cancel(?:ed|led)|user cancel(?:ed|led)/i.test(error.message));
      if (!aborted) {
        console.error("Share failed:", error);
        toast({ title: "分享失败，请重试", variant: "destructive" });
      }
    }
  };

  const handleSave = async () => {
    if (!imageUrl) {
      alert("海报生成中，请稍后再试");
      return;
    }
    try {
      if (Capacitor.isNativePlatform()) {
        const uri = await saveImageToCache(imageUrl);
        let albumIdentifier: string | undefined;
        if (Capacitor.getPlatform() === "android") {
          const name = "穿什么呀";
          await Media.createAlbum({ name });
          const { path } = await Media.getAlbumsPath();
          albumIdentifier = `${path}/${name}`;
        }
        await Media.savePhoto({ path: uri, albumIdentifier, fileName: `outfit_${Date.now()}` });
        toast({ title: "已保存到相册", duration: 1000 });
      } else {
        // Web 环境兜底：浏览器下载
        const blob = await (await fetch(imageUrl)).blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `今日穿搭_${dateStr.replace(/\//g, "-")}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      console.error("Save failed:", e);
      toast({ title: "保存失败，请重试", variant: "destructive" });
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
        {imageUrl && <img src={imageUrl} alt="穿搭海报" className="w-full rounded-3xl shadow-xl" />}
        {/* ═══════ Poster Card ═══════ */}
        <div
          ref={posterRef}
          className="rounded-3xl overflow-hidden bg-white shadow-xl"
          style={{ padding: "20px 20px 16px", display: imageUrl ? "none" : undefined }}
        >
          {/* ═══ Top row ═══ */}
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full overflow-hidden border border-[#E0E0E0] bg-neutral-100 shrink-0">
                {profile.avatarUrl ? (
                  <CachedImage src={profile.avatarUrl} alt="" className="w-full h-full object-cover" crossOrigin="anonymous" />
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
            <div
              className="mb-4 rounded-2xl overflow-hidden relative"
              style={{ background: "linear-gradient(160deg, #FFFFFF 0%, #F2F6FB 100%)" }}
            >
              {/* 底部柔影：模拟柔光展示台，让衣物像轻轻摆在台上 */}
              <div className="pointer-events-none absolute inset-x-8 bottom-4 h-12 rounded-full bg-neutral-900/10 blur-2xl z-0" />
              <img
                src={thumbnail}
                alt="穿搭"
                crossOrigin="anonymous"
                className="relative z-10 w-full h-auto block"
                style={{
                  maxHeight: "50vh",
                  objectFit: "contain",
                  WebkitMaskImage: "linear-gradient(to right, transparent 0%, black 10%, black 90%, transparent 100%)",
                  maskImage: "linear-gradient(to right, transparent 0%, black 10%, black 90%, transparent 100%)",
                  filter: "drop-shadow(0 14px 26px rgba(30,41,59,0.14))",
                }}
              />
            </div>
          ) : (
            <div className="mb-4 rounded-2xl bg-neutral-50 h-40 flex flex-col items-center justify-center gap-2">
              <p className="text-xs text-muted-foreground">{preparing ? "正在生成穿搭预览…" : "暂无穿搭图"}</p>
              {preparing && <span className="text-[10px] text-neutral-400">图片较多时可能需要几秒</span>}
            </div>
          )}

          {/* ═══ Weather ═══ */}
          {weather && (
            <div className="text-center mb-2">
              <span className="text-xs text-[#888]" style={fangsong}>
                {weather.icon} {weather.temp}°C{weather.desc ? ` · ${weather.desc}` : ""}{scene ? ` · ${scene}` : ""}{outfitStyle ? ` · ${outfitStyle}` : ""}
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
              onClick={() => {
                generatedSignatureRef.current = "";
                setImageUrl("");
                setRetryCount(c => c + 1);
              }}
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
            disabled={preparing || generating || !imageUrl}
            className="flex flex-col items-center gap-1 text-foreground transition-transform active:scale-95 disabled:opacity-40"
          >
            <div className="w-12 h-12 rounded-full bg-white shadow-md flex items-center justify-center">
              {preparing || generating ? (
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
            disabled={preparing || generating || !imageUrl}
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
