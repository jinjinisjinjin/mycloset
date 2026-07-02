import { useState, useRef, useCallback } from "react";
import { Sparkles, Save, GripHorizontal } from "lucide-react";
import { WARDROBE_CATEGORIES, type ClothingItem, type OutfitScene } from "@/lib/store";
import CachedImage from "@/components/CachedImage";

interface WardrobePanelProps {
  wardrobe: ClothingItem[];
  filteredWardrobe: ClothingItem[];
  wardrobeCategory: string;
  setWardrobeCategory: (c: string) => void;
  activeItemIds?: Set<string>;
  handleItemClick: (item: ClothingItem) => void;
  handleToggleOutfit?: (item: ClothingItem) => void;
  selectedScene?: OutfitScene | null;
  activePanel: string;
  setActivePanel: (p: string) => void;
  setRecommendSeed: (s: number) => void;
  handleSaveOutfit: () => void;
  handleApplyRecommend: () => void;
}

/** Draggable-height wardrobe panel. Touch/mouse drag handle controls height 18vh–60vh. */
export default function WardrobePanel({
  wardrobe, filteredWardrobe, wardrobeCategory, setWardrobeCategory,
  activeItemIds, handleItemClick, handleToggleOutfit, selectedScene,
  activePanel, setActivePanel, setRecommendSeed,
  handleSaveOutfit, handleApplyRecommend
}: WardrobePanelProps) {
  const DEFAULT_H = 35;
  const MIN_H = 18;
  const MAX_H = 60;
  const [panelH, setPanelH] = useState(DEFAULT_H);
  const dragging = useRef(false);
  const startY = useRef(0);
  const startH = useRef(DEFAULT_H);

  const onDragStart = useCallback((clientY: number) => {
    dragging.current = true;
    startY.current = clientY;
    startH.current = panelH;
    document.body.style.userSelect = "none";
  }, [panelH]);

  const onDragMove = useCallback((clientY: number) => {
    if (!dragging.current) return;
    const dy = startY.current - clientY;
    const vh = window.innerHeight / 100;
    const newH = Math.min(MAX_H, Math.max(MIN_H, startH.current + dy / vh));
    setPanelH(newH);
  }, []);

  const onDragEnd = useCallback(() => {
    dragging.current = false;
    document.body.style.userSelect = "";
  }, []);

  return (
    <div
      className="bg-card/95 backdrop-blur-md border-t border-border/50 flex flex-col animate-fade-in shrink-0"
      style={{ height: `${panelH}vh` }}
    >
      {/* Drag handle */}
      <div
        className="flex items-center justify-center py-1.5 cursor-ns-resize touch-none select-none border-b border-border/30 active:bg-secondary/20"
        onMouseDown={(e) => { e.preventDefault(); onDragStart(e.clientY); }}
        onTouchStart={(e) => { onDragStart(e.touches[0].clientY); }}
        onMouseMove={(e) => onDragMove(e.clientY)}
        onTouchMove={(e) => onDragMove(e.touches[0].clientY)}
        onMouseUp={onDragEnd}
        onTouchEnd={onDragEnd}
        onMouseLeave={onDragEnd}
      >
        <GripHorizontal size={16} className="text-muted-foreground/50" />
      </div>

      {/* Category tabs + actions */}
      <div className="flex items-center border-b border-border/30 shrink-0">
        <div className="flex-1 flex gap-1 px-2 py-1.5 overflow-x-auto scrollbar-hide">
          {WARDROBE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setWardrobeCategory(cat)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                wardrobeCategory === cat
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary/60 text-secondary-foreground"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 pr-2 shrink-0 border-l border-border/30 pl-2">
          {selectedScene && (
            <span className="text-[10px] text-primary font-medium mr-1">{selectedScene}</span>
          )}
          <button
            onClick={() => {
              setActivePanel(activePanel === "wardrobe-recommend" ? "wardrobe" : "wardrobe-recommend");
              setRecommendSeed(Date.now());
            }}
            className={`rounded-full p-1.5 ${
              activePanel === "wardrobe-recommend"
                ? "bg-primary text-primary-foreground"
                : "bg-secondary/60 text-muted-foreground"
            }`}
          >
            <Sparkles size={14} />
          </button>
          <button
            onClick={handleSaveOutfit}
            className="rounded-full bg-primary p-1.5 text-primary-foreground"
          >
            <Save size={14} />
          </button>
        </div>
      </div>

      {/* Grid — scrollable with visible scrollbar, scroll contained */}
      <div
        className="flex-1 overflow-y-auto px-2 py-1.5 wardrobe-scroll"
      >
        {filteredWardrobe.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-6">
            该分类下暂无单品，去「衣橱」页上传吧
          </p>
        ) : (
          <div className="grid grid-cols-5 gap-1.5">
            {filteredWardrobe.map((item) => (
              <div key={item.id} className="relative rounded-lg p-0.5 bg-secondary/40">
                <button onClick={() => handleItemClick(item)} className="w-full">
                  <div className="aspect-square rounded-md overflow-hidden bg-secondary/50 mb-0.5">
                    {item.imageUrl ? (
                      <CachedImage src={item.imageUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[10px] text-neutral-400">{item.name || item.category}</div>
                    )}
                  </div>
                  <p className="text-[9px] truncate text-center">
                    {item.name || item.category}
                  </p>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleItemClick(item);
                  }}
                  className="absolute top-1 right-1 w-4 h-4 rounded-full bg-background/80 backdrop-blur-sm flex items-center justify-center text-muted-foreground border border-border/40"
                >
                  <span className="text-[8px] font-bold leading-none">i</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
