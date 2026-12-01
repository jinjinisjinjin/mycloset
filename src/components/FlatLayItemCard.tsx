import CachedImage from "@/components/CachedImage";
import type { ClothingItem } from "@/lib/store";

interface FlatLayItemCardProps {
  item: ClothingItem;
  size?: "sm" | "md" | "lg";
  onClick?: (item: ClothingItem) => void;
  active?: boolean;
  showLabel?: boolean;
}

const sizeMap = {
  sm: { card: "w-16", img: "aspect-square", font: "text-[9px]", spacing: "p-1 gap-0.5" },
  md: { card: "w-28", img: "aspect-square", font: "text-[10px]", spacing: "p-1.5 gap-1" },
  lg: { card: "w-full", img: "aspect-[4/5]", font: "text-xs", spacing: "p-2 gap-1" },
};

export default function FlatLayItemCard({
  item,
  size = "md",
  onClick,
  active = false,
  showLabel = true,
}: FlatLayItemCardProps) {
  const s = sizeMap[size];

  return (
    <button
      onClick={() => onClick?.(item)}
      className={`${s.card} rounded-xl overflow-hidden transition-all duration-200 bg-white border ${
        active
          ? "ring-2 ring-primary border-primary/30 shadow-md scale-[1.02]"
          : "border-border/30 shadow-sm hover:shadow-md hover:scale-[1.01]"
      }`}
    >
      {/* Image */}
      <div className={`${s.img} bg-secondary/30 overflow-hidden flex items-center justify-center`}>
        {item.imageUrl ? (
          <CachedImage
            src={item.imageUrl}
            alt={item.name || item.category}
            className="w-full h-full object-cover"
          />
        ) : (
          <span className="text-xs text-neutral-400">{item.name || item.category}</span>
        )}
      </div>

      {/* Label */}
      {showLabel && (
        <div className={`${s.spacing} text-center`}>
          <p className={`${s.font} font-medium text-foreground truncate leading-tight`}>
            {item.name || item.category}
          </p>
          <p className={`${s.font} text-muted-foreground truncate leading-tight`}>
            {item.tags?.slice(0, 2).join(" · ") || item.category}
          </p>
        </div>
      )}
    </button>
  );
}
