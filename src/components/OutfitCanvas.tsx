import { useMemo, useState, useEffect } from "react";
import type { ClothingItem } from "@/lib/store";
import { autoCropImage } from "@/lib/autoCrop";
import { ONE_PIECE_GROUP, classifyGroup } from "@/lib/categoryGroups";
import CachedImage from "@/components/CachedImage";

interface OutfitCanvasProps {
  items: ClothingItem[];
  onItemClick?: (item: ClothingItem) => void;
}

/** Auto-cropped image — trims white/transparent padding on mount.
 *  裁剪结果是自包含的 data URL，直接作为最终显示源（originalSrc 也传它），
 *  避免被 CachedImage 的 originalSrc 逻辑用原图覆盖；跨 App 重启/清空再推荐都稳定可渲染。 */
function CroppedImage({ src, alt, className = "", onError }: { src: string; alt: string; className?: string; onError?: () => void }) {
  const [cropped, setCropped] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    autoCropImage(src).then((url) => {
      if (active) setCropped(url);
    });
    return () => { active = false; };
  }, [src]);

  if (cropped) {
    return (
      <CachedImage
        src={cropped}
        alt={alt}
        className={`w-full h-full object-contain ${className}`}
        originalSrc={cropped}
        onError={onError}
      />
    );
  }
  return (
    <CachedImage
      src={src}
      alt={alt}
      className={`w-full h-full object-contain ${className}`}
      originalSrc={src}
      onError={onError}
    />
  );
}

function ItemThumb({ item, onClick, style }: { item: ClothingItem; onClick?: (item: ClothingItem) => void; style: React.CSSProperties }) {
  // 平铺画布优先使用透明商品图，避免白色方块遮挡搭配背景。
  // 旧数据没有 transparentUrl 时仍兼容白底 imageUrl。
  const primary = item.transparentUrl || item.imageUrl || "";
  const secondary =
    item.transparentUrl && item.imageUrl && item.transparentUrl !== item.imageUrl
      ? item.imageUrl
      : undefined;
  const [currentSrc, setCurrentSrc] = useState(primary);

  // 切换单品时重置当前显示源
  useEffect(() => { setCurrentSrc(primary); }, [primary]);

  if (!currentSrc) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <span className="text-[10px] text-neutral-300 truncate px-1">{item.name || item.category}</span>
      </div>
    );
  }

  return (
    <button
      onClick={() => onClick?.(item)}
      className="shrink-0 transition-transform hover:scale-105"
      style={style}
    >
      <CroppedImage
        src={currentSrc}
        alt=""
        className="drop-shadow-[0_3px_5px_rgba(0,0,0,0.12)]"
        onError={() => { if (secondary) setCurrentSrc(secondary); }}
      />
    </button>
  );
}

/** Pure-render adaptive canvas. No text, no borders, only images. */
/** 核心衣物按「上装 → 外套/西装 → 连衣裙 → 下装」顺序由上到下排列 */
function sortMains(items: ClothingItem[]): ClothingItem[] {
  const order: Record<string, number> = {
    外套: 1,
    西装: 2,
    上衣: 3,
    连衣裙: 4,
    裤子: 5,
    裙子: 6,
  };
  return [...items].sort((a, b) => (order[a.category] ?? 99) - (order[b.category] ?? 99));
}

export default function OutfitCanvas({ items, onItemClick }: OutfitCanvasProps) {
  const { mains, accessories } = useMemo(() => {
    const m: ClothingItem[] = [];
    const a: ClothingItem[] = [];
    for (const item of items) {
      if (classifyGroup(item.category) === "main") m.push(item);
      else a.push(item);
    }
    return { mains: sortMains(m), accessories: a };
  }, [items]);

  const accCount = accessories.length;
  const mainCount = mains.length;
  const isEmpty = items.length === 0 || items.every(it => !it.imageUrl);
  const hasMains = mainCount > 0;


  const isSoloDress = mainCount === 1 && ONE_PIECE_GROUP.has(mains[0].category) || (mains.length === 1 && (mains[0].subCategory?.includes("连衣裙") || mains[0].subCategory?.includes("连体")));

  // Sparse outfits should use the available canvas generously. As more pieces
  // are added, visual size steps down progressively instead of staying fixed.
  const mainVisualSize = mainCount <= 1
    ? { width: "min(68vw, 310px)", maxHeight: isSoloDress ? "min(58vh, 460px)" : "min(44vh, 360px)" }
    : mainCount === 2
      ? { width: "min(58vw, 250px)", maxHeight: "min(34vh, 300px)" }
      : mainCount === 3
        ? { width: "min(52vw, 215px)", maxHeight: "min(25vh, 225px)" }
        : { width: "min(45vw, 185px)", maxHeight: "min(20vh, 180px)" };

  const mainAspectRatio = (item: ClothingItem) => {
    const label = `${item.category || ""} ${item.subCategory || ""}`;
    if (ONE_PIECE_GROUP.has(item.category) || /连衣|连体/.test(label)) return "0.68 / 1";
    if (/裤/.test(label)) return "0.72 / 1";
    if (/裙/.test(label)) return "0.82 / 1";
    if (/上衣|外套|衬衫|T恤|卫衣|毛衣|针织|夹克|大衣/.test(label)) return "1.08 / 1";
    return "0.9 / 1";
  };

  const accessoryVisualSize = accCount <= 1
    ? "min(24vw, 112px)"
    : accCount === 2
      ? "min(21vw, 94px)"
      : accCount <= 4
        ? "min(18vw, 78px)"
        : "min(15vw, 66px)";


  if (isEmpty) {
    return (
      <div data-outfit-canvas="" className="flex items-center justify-center h-full">
        <div className="w-full h-full bg-white rounded-2xl flex items-center justify-center">
          <span className="text-sm text-neutral-300">快来搭一套～</span>
        </div>
      </div>
    );
  }

  // ── Scenario 3: only accessories, no mains ──
  if (!hasMains) {
    const accessoryOnlySize = accCount === 1
      ? "min(52vw, 240px)"
      : accCount === 2
        ? "min(38vw, 175px)"
        : accCount <= 4
          ? "min(28vw, 125px)"
          : "min(21vw, 92px)";
    return (
      <div className="flex items-center justify-center h-full p-3" data-outfit-canvas="">
        <div className="h-full w-full rounded-2xl bg-neutral-100/60 overflow-hidden">
          <div className="h-full w-full flex items-center justify-center bg-white rounded-2xl">
            <div className="flex flex-wrap gap-2 justify-center items-center">
              {accessories.map((item) => (
                <ItemThumb
                  key={item.id}
                  item={item}
                  onClick={onItemClick}
                  style={{ width: accessoryOnlySize, height: accessoryOnlySize }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Core layout: 核心组左 + 配饰组右 (all scenarios) ──
  const accWidth = accCount === 0 ? 0 : accCount === 1 ? 27 : accCount === 2 ? 30 : 34;
  const mainWidth = 100 - accWidth;

  return (
    <div data-outfit-canvas="" className="flex justify-center h-full overflow-hidden" style={{ padding: "0.5rem 0.5rem 0 0.5rem" }}>
      <div className="h-full w-full rounded-2xl bg-[#F7F7F7] overflow-hidden flex gap-2 p-2">
        {/* 左侧：核心组 */}
        <div
          className="flex flex-col items-center justify-center overflow-hidden"
          style={{ flex: `0 0 ${mainWidth}%` }}
        >
          <div className="flex flex-col items-center justify-center gap-3 w-full h-full py-2">
            {mains.map((item) => {
              return (
                <ItemThumb
                  key={item.id}
                  item={item}
                  onClick={onItemClick}
                  style={{
                    width: mainVisualSize.width,
                    height: "auto",
                    aspectRatio: mainAspectRatio(item),
                    maxWidth: "92%",
                    maxHeight: mainVisualSize.maxHeight,
                    flex: "0 1 auto",
                  }}
                />
              );
            })}
          </div>
        </div>
        {/* 右侧：配饰组 */}
        {accCount > 0 && (
          <div
            className="flex flex-col items-center justify-center overflow-hidden"
            style={{ flex: `0 0 ${accWidth}%` }}
          >
            <div className="flex flex-col items-center justify-center gap-2 w-full h-full py-2">
              {accessories.map((item) => (
                <ItemThumb
                  key={item.id}
                  item={item}
                  onClick={onItemClick}
                  style={{
                    width: accessoryVisualSize,
                    height: accessoryVisualSize,
                    maxWidth: "88%",
                  }}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
