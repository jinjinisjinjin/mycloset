import { useMemo } from "react";
import type { ClothingItem } from "@/lib/store";
import OutfitZone from "./OutfitZone";

/**
 * Category → Zone mapping for flat lay display.
 * Groups clothing items into visual zones: Top, Bottom, Shoes, Accessories.
 */
const ZONE_MAP: Record<string, { zone: string; icon: string; order: number }> = {
  // Old wardrobe category names
  "外套":  { zone: "上装",  icon: "🧥", order: 1 },
  "上衣":  { zone: "上装",  icon: "🧥", order: 1 },
  "裤子":  { zone: "下装",  icon: "👖", order: 2 },
  "裙子":  { zone: "下装",  icon: "👗", order: 2 },
  "鞋子":  { zone: "鞋履",  icon: "👟", order: 3 },
  "包包":  { zone: "配饰",  icon: "👜", order: 4 },
  "帽子":  { zone: "配饰",  icon: "🎩", order: 4 },
  "腰带":  { zone: "配饰",  icon: "⛓️", order: 4 },
  "围巾/丝巾/手套": { zone: "配饰", icon: "🧣", order: 4 },
  围巾: { zone: "配饰", icon: "🧣", order: 4 },
  丝巾: { zone: "配饰", icon: "🧣", order: 4 },
  手套: { zone: "配饰", icon: "🧤", order: 4 },
  项链: { zone: "配饰", icon: "📿", order: 4 },
  耳环发饰: { zone: "配饰", icon: "💍", order: 4 },
  耳环: { zone: "配饰", icon: "💎", order: 4 },
  发饰: { zone: "配饰", icon: "🎀", order: 4 },
  // DB schema clothing_category enum values
  "下装":  { zone: "下装",  icon: "👖", order: 2 },
  "鞋":    { zone: "鞋履",  icon: "👟", order: 3 },
  "配饰":  { zone: "配饰",  icon: "👜", order: 4 },
};

interface ZoneGroup {
  zone: string;
  icon: string;
  items: ClothingItem[];
  columns: 1 | 2 | 3 | 4;
  order: number;
}

interface FlatLayOutfitProps {
  items: ClothingItem[];
  onItemClick?: (item: ClothingItem) => void;
  activeItemId?: string;
  emptyMessage?: string;
}

export default function FlatLayOutfit({
  items,
  onItemClick,
  activeItemId,
  emptyMessage = "暂无穿搭单品",
}: FlatLayOutfitProps) {
  const zones = useMemo<ZoneGroup[]>(() => {
    if (items.length === 0) return [];

    const groups: Record<string, ZoneGroup> = {};

    for (const item of items) {
      const cfg = ZONE_MAP[item.category];
      if (!cfg) continue;

      if (!groups[cfg.zone]) {
        groups[cfg.zone] = {
          zone: cfg.zone,
          icon: cfg.icon,
          items: [],
          columns: cfg.zone === "配饰" ? 4 : 2,
          order: cfg.order,
        };
      }
      groups[cfg.zone].items.push(item);
    }

    // Sort by defined order
    return Object.values(groups).sort((a, b) => a.order - b.order);
  }, [items]);

  if (zones.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
        <span className="text-4xl mb-3"/>
        <p className="text-sm">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 px-3 py-4">
      {zones.map((zone) => (
        <OutfitZone
          key={zone.zone}
          title={zone.zone}
          icon={zone.icon}
          items={zone.items}
          columns={zone.columns}
          cardSize="lg"
          onItemClick={onItemClick}
          activeItemId={activeItemId}
        />
      ))}
    </div>
  );
}
