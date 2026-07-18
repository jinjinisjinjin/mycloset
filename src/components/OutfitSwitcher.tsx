import { useState, useMemo } from "react";
import { X, Search } from "lucide-react";
import type { ClothingItem } from "@/lib/store";
import FlatLayItemCard from "./FlatLayItemCard";

interface OutfitSwitcherProps {
  open: boolean;
  onClose: () => void;
  category: string;
  wardrobe: ClothingItem[];
  currentItemId: string;
  onSelect: (item: ClothingItem) => void;
}

/**
 * Modal popup for swapping a single item in the outfit.
 * Filters wardrobe by the target category and shows all alternatives.
 */
export default function OutfitSwitcher({
  open,
  onClose,
  category,
  wardrobe,
  currentItemId,
  onSelect,
}: OutfitSwitcherProps) {
  const [search, setSearch] = useState("");

  const alternatives = useMemo(() => {
    return wardrobe.filter(
      (item) =>
        item.category === category &&
        item.id !== currentItemId &&
        (!search || (item.name || "").includes(search) || item.tags?.some((t) => t.includes(search)))
    );
  }, [wardrobe, category, currentItemId, search]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-foreground/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-card rounded-t-2xl animate-fade-in max-h-[70vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 pt-4 pb-2 border-b border-border/30">
          <div>
            <h3 className="text-base font-semibold text-foreground">换一件</h3>
            <p className="text-xs text-muted-foreground">选择同品类单品替换</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-secondary/60 flex items-center justify-center"
          >
            <X size={16} />
          </button>
        </div>

        {/* Search */}
        <div className="px-4 py-2">
          <div className="flex items-center gap-2 rounded-lg bg-secondary/40 px-3 py-2">
            <Search size={14} className="text-muted-foreground shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索同品类单品..."
              className="flex-1 bg-transparent text-sm outline-none text-foreground placeholder:text-muted-foreground"
              autoFocus
            />
          </div>
        </div>

        {/* Grid */}
        <div className="app-scroll-surface flex-1 px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
          {alternatives.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <span className="text-3xl mb-2">🔍</span>
              <p className="text-sm">{search ? "未找到匹配单品" : "暂无同品类备选单品"}</p>
              <p className="text-xs mt-1">请先在衣橱中添加更多{category}</p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3 pt-3">
              {alternatives.map((item) => (
                <FlatLayItemCard
                  key={item.id}
                  item={item}
                  size="md"
                  onClick={() => {
                    onSelect(item);
                    onClose();
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
