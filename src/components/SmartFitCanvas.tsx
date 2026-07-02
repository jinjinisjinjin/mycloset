import { useMemo } from "react";
import type { ClothingItem } from "@/lib/store";
import LazyImage from "./LazyImage";

// ── Classification helpers ──────────────────────────────────────────

const BODY_PATTERNS = [
  "连衣裙", "连体衣", "连体裤", "套装", "旗袍",
  "公主裙", "吊带裙", "背带裙", "长款", "西装",
];
const ACCESSORY_NAME_PATTERNS = ["项链", "耳环", "耳钉", "头饰", "发箍", "发带", "手链", "戒指", "胸针", "丝巾", "围巾", "腰带", "皮带", "手镯", "墨镜"];

interface ClassifiedItems {
  body: ClothingItem[];
  tops: ClothingItem[];
  bottoms: ClothingItem[];
  outerwear: ClothingItem[];
  bigAccessories: ClothingItem[];
  smallAccessories: ClothingItem[];
}

function classifyItems(items: ClothingItem[]): ClassifiedItems {
  const result: ClassifiedItems = {
    body: [], tops: [], bottoms: [], outerwear: [],
    bigAccessories: [], smallAccessories: [],
  };

  const BIG_ACC = new Set(["鞋子", "包", "包包", "帽子"]);

  for (const item of items) {
    const name = item.name || "";
    const sub = item.subCategory || "";

    if (BODY_PATTERNS.some((p) => sub.includes(p) || name.includes(p))) {
      result.body.push(item);
    } else if (item.category === "外套" || item.category === "马甲" || item.category === "西装") {
      result.outerwear.push(item);
    } else if (item.category === "上衣") {
      result.tops.push(item);
    } else if (item.category === "裤子") {
      result.bottoms.push(item);
    } else if (item.category === "裙子") {
      if (
        sub.includes("连衣裙") || sub.includes("连体") ||
        sub.includes("吊带") || sub.includes("背带裙") ||
        sub.includes("公主") || sub.includes("旗袍")
      ) {
        result.body.push(item);
      } else {
        result.bottoms.push(item);
      }
    } else if (BIG_ACC.has(item.category)) {
      result.bigAccessories.push(item);
    } else if (ACCESSORY_NAME_PATTERNS.some((p) => (name + sub).includes(p))) {
      result.smallAccessories.push(item);
    } else {
      // 兜底：未知类别归配饰
      result.smallAccessories.push(item);
    }
  }

  return result;
}

// ── Component ────────────────────────────────────────────────────────

interface SmartFitCanvasProps {
  items: ClothingItem[];
  className?: string;
  onItemClick?: (item: ClothingItem) => void;
  activeItemIds?: Set<string>;
}

const ITEM_SHADOW = "drop-shadow(0 2px 8px hsl(42 40% 70% / 0.20))";

export default function SmartFitCanvas({ items, className = "", onItemClick, activeItemIds }: SmartFitCanvasProps) {
  const classified = useMemo(() => classifyItems(items), [items]);

  const bigOrder: Record<string, number> = { "帽子": 1, "包包": 2, "鞋子": 3 };
  const sortedBig = useMemo(
    () =>
      [...classified.bigAccessories].sort(
        (a, b) => (bigOrder[a.category] || 0) - (bigOrder[b.category] || 0)
      ),
    [classified.bigAccessories]
  );

  const accessories = useMemo(
    () => [...sortedBig, ...classified.smallAccessories],
    [sortedBig, classified.smallAccessories]
  );

  const hasBody = classified.body.length > 0;
  const hasTops = classified.tops.length > 0;
  const hasBottoms = classified.bottoms.length > 0;
  const hasOuterwear = classified.outerwear.length > 0;
  const hasAccessories = accessories.length > 0;
  const accCount = accessories.length;

  // Dynamic left/right width by accessory count
  const rightWidth = accCount === 0 ? "w-0 overflow-hidden" : accCount <= 2 ? "w-[30%]" : "w-[40%]";
  const leftWidth  = accCount === 0 ? "w-full" : accCount <= 2 ? "w-[70%]" : "w-[60%]";

  const itemUrl = (item: ClothingItem) => item.transparentUrl || item.imageUrl;
  const isActive = (item: ClothingItem) => activeItemIds?.has(item.id);

  const renderItemWrapper = (item: ClothingItem, inner: React.ReactNode, extraClass = "") => (
    <div
      key={item.id}
      className={`cursor-pointer transition-all ${extraClass} ${
        isActive(item) ? "ring-2 ring-primary/40 rounded-lg" : ""
      }`}
      style={{ filter: ITEM_SHADOW }}
      onClick={(e) => {
        e.stopPropagation();
        onItemClick?.(item);
      }}
    >
      {inner}
    </div>
  );

  if (items.length === 0) {
    return (
      <div
        className={`rounded-[1rem] bg-white border border-gray-100 flex flex-col items-center justify-center gap-3 text-muted-foreground ${className}`}
        style={{ minHeight: 280 }}
      >
        
        <p className="text-sm">暂无穿搭单品</p>
      </div>
    );
  }

  return (
    <div className={`rounded-[1rem] bg-white border border-gray-100 h-full ${className}`}>
      <div className="flex h-full">
        {/* ── Left zone — dynamic width ── */}
        <div className={`${leftWidth} relative flex items-center justify-center p-3 transition-all duration-300 ease-out`}>
          {hasBody ? (
            /* Body mode: dress centered with vertical padding, outerwear overlaid */
            <div className="relative w-full h-full flex flex-col justify-center py-[8%]">
              <div className="flex-1 flex items-center justify-center relative min-h-0">
                {classified.body.slice(0, 1).map((item) =>
                  renderItemWrapper(item,
                    <LazyImage
                      src={itemUrl(item)}
                      alt={item.name || "主体"}
                      className="w-auto h-auto max-w-full max-h-full object-contain"
                      preload
                    />,
                    "flex items-center justify-center h-full w-full"
                  )
                )}
                {hasOuterwear &&
                  classified.outerwear.slice(0, 1).map((item) =>
                    <div
                      key={item.id}
                      className="absolute inset-0 flex items-center justify-center translate-x-[4px] translate-y-[3px] pointer-events-none"
                      style={{ filter: ITEM_SHADOW }}
                    >
                      <LazyImage
                        src={itemUrl(item)}
                        alt={item.name || "外套"}
                        className="w-auto h-auto max-w-full max-h-full object-contain"
                        preload
                      />
                    </div>
                  )}
              </div>
            </div>
          ) : (
            /* Top + Bottom stacked mode — auto-height for single-category */
            <div className="flex flex-col gap-1 w-full h-full justify-center">
              {hasTops ? (
                /* Tops area — up to 2 layers stacked */
                <div className={`relative flex items-end justify-center min-h-0 ${hasBottoms ? "flex-1" : "flex-1"}`}
                  style={!hasBottoms ? { flex: "1 1 auto" } : undefined}>
                  {classified.tops.slice(0, 2).map((item, idx) => {
                    const isInner = idx === 0;
                    return (
                      <div
                        key={item.id}
                        className={`cursor-pointer transition-all ${
                          isInner
                            ? "h-full flex items-end justify-center"
                            : "absolute inset-0 flex items-end justify-center"
                        } ${isActive(item) ? "ring-2 ring-primary/40 rounded-lg" : ""}`}
                        style={{
                          filter: ITEM_SHADOW,
                          ...(isInner ? {} : { transform: "translateX(2px) translateY(-1px)" }),
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onItemClick?.(item);
                        }}
                      >
                        <LazyImage
                          src={itemUrl(item)}
                          alt={item.name || "上装"}
                          className="h-full w-auto max-w-full object-contain object-bottom"
                          preload
                        />
                      </div>
                    );
                  })}
                  {hasOuterwear && !hasBody &&
                    classified.outerwear.slice(0, 1).map((item) => (
                      <div
                        key={item.id}
                        className="absolute top-0 left-0 right-0 h-full flex items-end justify-center translate-x-[3px] pointer-events-none"
                        style={{ filter: ITEM_SHADOW }}
                      >
                        <LazyImage
                          src={itemUrl(item)}
                          alt={item.name || "外套"}
                          className="h-full w-auto max-w-full object-contain object-bottom"
                          preload
                        />
                      </div>
                    ))}
                </div>
              ) : hasOuterwear ? (
                /* Only outerwear, no tops — render outerwear as main piece */
                <div className="flex-1 flex items-center justify-center min-h-0">
                  {classified.outerwear.slice(0, 1).map((item) =>
                    renderItemWrapper(item,
                      <LazyImage
                        src={itemUrl(item)}
                        alt={item.name || "外套"}
                        className="h-full w-auto max-w-full object-contain"
                        preload
                      />,
                      "h-full flex items-center justify-center"
                    )
                  )}
                </div>
              ) : null}

              {hasBottoms && (
                /* Bottoms area */
                <div className={`flex items-start justify-center min-h-0 ${hasTops ? "flex-1" : "flex-1"}`}
                  style={!hasTops ? { flex: "1 1 auto" } : undefined}>
                  {classified.bottoms.slice(0, 1).map((item) =>
                    renderItemWrapper(item,
                      <LazyImage
                        src={itemUrl(item)}
                        alt={item.name || "下装"}
                        className="h-full w-auto max-w-full object-contain object-top"
                        preload
                      />,
                      "h-full flex items-start justify-center"
                    )
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Right zone 35% — unified accessory grid ── */}
        <div className={`${rightWidth} p-2 flex items-center transition-all duration-300 ease-out`}>
          {hasAccessories ? (
            <div className="w-full h-full flex flex-col justify-center overflow-hidden">
              <div
                className="grid grid-cols-2 gap-x-2 gap-y-[10px] w-full overflow-y-auto scrollbar-hide"
                style={{ alignContent: accessories.length <= 3 ? "center" : "start" }}
              >
                {accessories.map((item) => (
                  <div
                    key={item.id}
                    className="aspect-square rounded-xl bg-secondary/30 flex items-center justify-center cursor-pointer transition-all overflow-hidden"
                    style={{ filter: ITEM_SHADOW }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onItemClick?.(item);
                    }}
                  >
                    <div className={`w-full h-full flex items-center justify-center p-1.5 transition-all ${
                      isActive(item) ? "ring-2 ring-primary/40 rounded-xl" : ""
                    }`}>
                      <LazyImage
                        src={itemUrl(item)}
                        alt={item.name || item.category}
                        className="w-full h-full object-contain"
                        preload
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center w-full h-full text-muted-foreground/25">
              <span className="text-2xl">· · ·</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export { classifyItems };
export type { ClassifiedItems };