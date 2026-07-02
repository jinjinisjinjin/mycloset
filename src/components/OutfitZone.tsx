import type { ClothingItem } from "@/lib/store";
import FlatLayItemCard from "./FlatLayItemCard";

interface OutfitZoneProps {
  title: string;
  icon?: string;
  items: ClothingItem[];
  columns?: 1 | 2 | 3 | 4;
  cardSize?: "sm" | "md" | "lg";
  onItemClick?: (item: ClothingItem) => void;
  activeItemId?: string;
}

export default function OutfitZone({
  title,
  icon,
  items,
  columns = 2,
  cardSize = "md",
  onItemClick,
  activeItemId,
}: OutfitZoneProps) {
  if (items.length === 0) return null;

  const gridCols = columns === 1
    ? "grid-cols-1"
    : columns === 2
    ? "grid-cols-2"
    : columns === 3
    ? "grid-cols-3"
    : "grid-cols-4";

  return (
    <div className="animate-fade-in">
      {/* Zone header */}
      <div className="flex items-center gap-1.5 mb-2 px-1">
        {icon && <span className="text-sm">{icon}</span>}
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          {title}
        </h3>
        <span className="text-[10px] text-muted-foreground/60">
          {items.length}件
        </span>
      </div>

      {/* Items grid */}
      <div className={`grid ${gridCols} gap-2`}>
        {items.map((item) => (
          <FlatLayItemCard
            key={item.id}
            item={item}
            size={cardSize}
            onClick={onItemClick}
            active={activeItemId === item.id}
          />
        ))}
      </div>
    </div>
  );
}
