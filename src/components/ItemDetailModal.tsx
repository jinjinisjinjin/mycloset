import { X, Pencil, Calendar, Ruler, Scissors, Sun, MapPin, ShoppingBag, Hash } from "lucide-react";
import { ClothingItem, loadOutfits } from "@/lib/store";
import { useApp } from "@/contexts/AppContext";
import { useMemo } from "react";
import CachedImage from "@/components/CachedImage";

interface Props {
  item: ClothingItem;
  onClose: () => void;
  onEdit?: (item: ClothingItem) => void;
}

function formatDate(iso: string) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  } catch { return iso; }
}

export default function ItemDetailModal({ item, onClose, onEdit }: Props) {
  const { settings } = useApp();

  // 计算穿过天数：遍历所有穿搭记录，统计该衣物出现的不同日期数
  const wornDays = useMemo(() => {
    const records = loadOutfits();
    const dates = new Set<string>();
    for (const r of records) {
      if (r.items.some(i => i.id === item.id)) {
        dates.add(r.date);
      }
    }
    return dates.size;
  }, [item.id]);

  // 手绘可爱笑脸 SVG
const SmileFace = () => (
  <svg width="80" height="80" viewBox="0 0 100 100" fill="none" className="stroke-muted-foreground/40" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    {/* 脸 */}
    <ellipse cx="50" cy="52" rx="38" ry="36" strokeDasharray="4 3" />
    {/* 左眼 */}
    <ellipse cx="36" cy="44" rx="4" ry="5" fill="currentColor" stroke="none" />
    {/* 右眼 */}
    <ellipse cx="64" cy="44" rx="4" ry="5" fill="currentColor" stroke="none" />
    {/* 嘴 */}
    <path d="M38 62 Q50 76 62 62" strokeDasharray="3 2" />
    {/* 左腮红 */}
    <ellipse cx="24" cy="56" rx="6" ry="4" stroke="none" fill="currentColor" opacity="0.3" />
    {/* 右腮红 */}
    <ellipse cx="76" cy="56" rx="6" ry="4" stroke="none" fill="currentColor" opacity="0.3" />
  </svg>
);

// Build info rows for clean layout
  const infoRows: { icon: React.ReactNode; label: string; value: string }[] = [];

  if (item.category) {
    infoRows.push({ icon: <Hash size={13} />, label: "分类", value: item.subCategory ? `${item.category} · ${item.subCategory}` : item.category });
  }

  if (settings.priceVisible && item.price > 0) {
    infoRows.push({ icon: <ShoppingBag size={13} />, label: "价格", value: `¥${item.price}` });
  }

  if (item.size) {
    infoRows.push({ icon: <Ruler size={13} />, label: "尺寸", value: item.size });
  }

  if (item.material) {
    infoRows.push({ icon: <Scissors size={13} />, label: "材质", value: item.material });
  }

  if (item.season) {
    infoRows.push({ icon: <Sun size={13} />, label: "季节", value: item.season });
  }

  if (item.scene) {
    infoRows.push({ icon: <MapPin size={13} />, label: "场景", value: item.scene });
  }

  if (item.purchaseDate) {
    infoRows.push({ icon: <Calendar size={13} />, label: "购入时间", value: formatDate(item.purchaseDate) });
  }

  if (item.notes) {
    infoRows.push({ icon: null, label: "备注", value: item.notes });
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-foreground/40 backdrop-blur-sm" onClick={onClose}>
      <div className="app-scroll-surface glass-card w-[85vw] max-w-sm p-5 animate-fade-in relative max-h-[85dvh]" onClick={e => e.stopPropagation()}>
        <button onClick={onClose} className="absolute top-3 right-3 rounded-full bg-secondary p-1.5 z-10">
          <X size={16} />
        </button>

        {/* Image + worn badge overlay */}
        <div className="relative aspect-[4/5] rounded-2xl bg-secondary/40 flex items-center justify-center overflow-hidden mb-4">
          {item.imageUrl ? (
            <CachedImage src={item.imageUrl} alt={item.name || item.category} className="w-full h-full object-cover" />
          ) : (
            <SmileFace />
          )}
          {/* 穿过X天 badge — 图片上方居中 */}
          <div className="absolute top-2 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-background/70 backdrop-blur-sm px-3 py-0.5 shadow-sm">
            <span className="text-[11px] text-foreground font-medium">
              穿过 <span className="text-xs font-bold">{wornDays}</span> 天
            </span>
          </div>
        </div>

        {/* Name & Tags */}
        {item.name && <h3 className="text-base font-semibold text-foreground mb-1">{item.name}</h3>}

        {item.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-3">
            {item.tags.map(tag => (
              <span key={tag} className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary font-medium">
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Info rows */}
        {infoRows.length > 0 && (
          <div className="space-y-0 mb-3">
            {infoRows.map((row, i) => (
              <div key={i}>
                {row.icon ? (
                  <div className="flex items-center gap-2 py-1.5 border-b border-border/20 last:border-0">
                    <span className="text-muted-foreground shrink-0">{row.icon}</span>
                    <span className="text-[11px] text-foreground shrink-0">{row.label}</span>
                    <span className="flex-1 text-[11px] text-foreground text-right truncate">{row.value}</span>
                  </div>
                ) : (
                  <div className="mt-2 p-3 rounded-xl bg-secondary/40">
                    <p className="text-[10px] text-foreground mb-0.5">备注</p>
                    <p className="text-xs text-foreground">{row.value}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Purchase link */}
        {item.purchaseLink && (
          <a href={item.purchaseLink} target="_blank" rel="noopener noreferrer"
            className="block text-center text-xs text-primary underline mb-2">
            查看购买链接
          </a>
        )}

        {/* Edit button */}
        {onEdit && (
          <button
            onClick={() => onEdit(item)}
            className="w-full rounded-lg bg-primary/10 py-2 text-sm font-medium text-primary flex items-center justify-center gap-1.5 hover:bg-primary/20 transition-colors"
          >
            <Pencil size={14} />
            编辑信息
          </button>
        )}
      </div>
    </div>
  );
}
