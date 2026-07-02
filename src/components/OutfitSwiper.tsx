import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import SmartFitCanvas from "./SmartFitCanvas";
import type { ClothingItem } from "@/lib/store";
import { useNavigate } from "react-router-dom";

interface OutfitSlot {
  id: string;
  label: string;
  items: ClothingItem[];
}

interface OutfitSwiperProps {
  outfits: OutfitSlot[];
  className?: string;
  onItemClick?: (item: ClothingItem) => void;
  activeItemIds?: Set<string>;
}

/**
 * Horizontal swipe carousel for multiple outfits.
 * Supports touch gesture left/right swipe and dot indicators.
 * Uses CSS transforms for 60fps performance — no layout thrashing.
 */
export default function OutfitSwiper({ outfits, className = "", onItemClick, activeItemIds }: OutfitSwiperProps) {
  const navigate = useNavigate();
  const [current, setCurrent] = useState(0);
  const touchStart = useRef(0);
  const touchCurrent = useRef(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const total = outfits.length;

  // Clamp current on outfits change
  useEffect(() => {
    if (current >= total) setCurrent(0);
  }, [total, current]);

  const goTo = useCallback(
    (i: number) => {
      const clamped = Math.max(0, Math.min(total - 1, i));
      setCurrent(clamped);
    },
    [total]
  );

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStart.current = e.touches[0].clientX;
    touchCurrent.current = e.touches[0].clientX;
    setDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!dragging) return;
    touchCurrent.current = e.touches[0].clientX;
    setDragOffset(touchCurrent.current - touchStart.current);
  };

  const handleTouchEnd = () => {
    if (!dragging) return;
    setDragging(false);
    const delta = touchCurrent.current - touchStart.current;
    if (delta < -60 && current < total - 1) goTo(current + 1);
    else if (delta > 60 && current > 0) goTo(current - 1);
    setDragOffset(0);
  };

  if (outfits.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
        
        <p className="text-sm">暂无穿搭</p>
      </div>
    );
  }

  const currentOutfit = outfits[current];

  // Virtual scroll: only render current ± 1
  const visibleIndices = useMemo(() => {
    const set = new Set<number>();
    set.add(current);
    if (current > 0) set.add(current - 1);
    if (current < total - 1) set.add(current + 1);
    return set;
  }, [current, total]);

  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {/* Carousel container */}
      <div
        ref={containerRef}
        className="relative overflow-hidden touch-pan-y select-none flex-1 min-h-0"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="flex h-full transition-transform duration-300 ease-out"
          style={{
            transform: `translateX(calc(-${current * 100}% + ${dragOffset}px))`,
          }}
        >
          {outfits.map((outfit, i) => (
            <div key={outfit.id} className="w-full h-full shrink-0 px-1">
              {visibleIndices.has(i) ? (
                <SmartFitCanvas items={outfit.items} onItemClick={onItemClick} activeItemIds={activeItemIds} />
              ) : (
                <div style={{ minHeight: 340 }} />
              )}
            </div>
          ))}
        </div>

        {/* Left arrow */}
        {current > 0 && (
          <button
            onClick={() => goTo(current - 1)}
            className="absolute left-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-card/80 backdrop-blur-sm border border-border/30 flex items-center justify-center shadow-sm"
          >
            <ChevronLeft size={16} className="text-foreground/70" />
          </button>
        )}

        {/* Right arrow */}
        {current < total - 1 && (
          <button
            onClick={() => goTo(current + 1)}
            className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-card/80 backdrop-blur-sm border border-border/30 flex items-center justify-center shadow-sm"
          >
            <ChevronRight size={16} className="text-foreground/70" />
          </button>
        )}
      </div>

      {/* Dots + label + view more */}
      <div className="flex items-center justify-center gap-1.5">
        {outfits.map((_, i) => (
          <button
            key={i}
            onClick={() => goTo(i)}
            className={`rounded-full transition-all ${
              i === current ? "w-5 h-2 bg-primary" : "w-2 h-2 bg-secondary-foreground/20"
            }`}
          />
        ))}
        {currentOutfit.label && (
          <span className="ml-2 text-[10px] text-muted-foreground">
            {currentOutfit.label} · {currentOutfit.items.length}件
          </span>
        )}
        <button
          onClick={() => navigate("/calendar")}
          className="ml-1 text-[10px] text-primary/70 hover:text-primary transition-colors flex items-center gap-0.5"
        >
          <MoreHorizontal size={12} /> 查看更多
        </button>
      </div>
    </div>
  );
}
