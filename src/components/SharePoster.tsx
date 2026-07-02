import { X, Share2 } from "lucide-react";
import { WeatherInfo } from "@/lib/store";
import DigitalAvatar from "./DigitalAvatar";

interface SharePosterProps {
  open: boolean;
  onClose: () => void;
  photoUrl?: string;
  weather?: WeatherInfo;
  outfitItems?: string[];
  height?: number;
  weight?: number;
}

const platforms = [
  { name: "朋友圈", icon: "💬", color: "bg-green-100" },
  { name: "小红书", icon: "📕", color: "bg-red-100" },
  { name: "微博", icon: "🔴", color: "bg-orange-100" },
  { name: "抖音", icon: "🎵", color: "bg-pink-100" },
];

export default function SharePoster({ open, onClose, photoUrl, weather, outfitItems, height, weight }: SharePosterProps) {
  if (!open) return null;

  const today = new Date();
  const dateStr = `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日`;
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  const dayStr = `星期${weekdays[today.getDay()]}`;

  const handleShare = (platform: string) => {
    // In a real app, this would trigger native sharing
    alert(`已生成海报，分享到${platform}（demo模式）`);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-foreground/40 backdrop-blur-sm" onClick={onClose}>
      <div className="relative w-[85vw] max-w-sm animate-fade-in" onClick={(e) => e.stopPropagation()}>
        {/* Poster */}
        <div className="rounded-3xl overflow-hidden bg-gradient-to-b from-secondary to-card p-6 pb-4">
          <div className="text-center mb-4">
            <h3 className="text-lg font-semibold text-foreground">今日穿搭</h3>
            <p className="text-xs text-muted-foreground">{dateStr} {dayStr}</p>
          </div>

          <div className="flex justify-center mb-4">
            <DigitalAvatar photoUrl={photoUrl} height={height} weight={weight} size="md" />
          </div>

          {weather && (
            <div className="text-center mb-3">
              <span className="text-sm">{weather.icon} {weather.temp}°C · {weather.description}</span>
            </div>
          )}

          {outfitItems && outfitItems.length > 0 && (
            <div className="flex flex-wrap justify-center gap-1 mb-4">
              {outfitItems.map((item, i) => (
                <span key={i} className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary font-medium">
                  {item}
                </span>
              ))}
            </div>
          )}

          <div className="text-center border-t border-border/40 pt-3">
            <p className="text-[10px] text-muted-foreground">Style Keeper · 快来穿我吧</p>
          </div>
        </div>

        {/* Share buttons */}
        <div className="mt-4 flex justify-center gap-4">
          {platforms.map((p) => (
            <button
              key={p.name}
              onClick={() => handleShare(p.name)}
              className={`flex flex-col items-center gap-1 rounded-2xl ${p.color} p-3 transition-transform active:scale-95`}
            >
              <span className="text-xl">{p.icon}</span>
              <span className="text-[10px] text-foreground/80">{p.name}</span>
            </button>
          ))}
        </div>

        <button
          onClick={onClose}
          className="absolute -top-2 -right-2 rounded-full bg-card p-2 shadow-md"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
