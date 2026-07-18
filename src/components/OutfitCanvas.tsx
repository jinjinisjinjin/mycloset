import { useMemo, useState, useEffect, useRef } from "react";
import type { ClothingItem } from "@/lib/store";
import { autoCropImage } from "@/lib/autoCrop";
import { ONE_PIECE_GROUP, classifyGroup } from "@/lib/categoryGroups";
import CachedImage from "@/components/CachedImage";

interface OutfitCanvasProps {
  items: ClothingItem[];
  onItemClick?: (item: ClothingItem) => void;
}

/** Auto-cropped image — trims white/transparent padding on mount */
function CroppedImage({ src, alt }: { src: string; alt: string }) {
  const [cropped, setCropped] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    autoCropImage(src).then((url) => {
      if (mountedRef.current) setCropped(url);
    });
    return () => { mountedRef.current = false; };
  }, [src]);

  if (cropped) {
    return <CachedImage src={cropped} alt={alt} className="w-full h-full object-contain" originalSrc={src} />;
  }
  return <CachedImage src={src} alt={alt} className="w-full h-full object-contain" originalSrc={src} />;
}

function ItemThumb({ item, onClick, style }: { item: ClothingItem; onClick?: (item: ClothingItem) => void; style: React.CSSProperties }) {
  // 平铺画布优先使用透明商品图，避免白色方块遮挡搭配背景。
  // 旧数据没有 transparentUrl 时仍兼容白底 imageUrl。
  const src = item.transparentUrl || item.imageUrl || undefined;
  return (
    <button
      onClick={() => onClick?.(item)}
      className="shrink-0 transition-transform hover:scale-105"
      style={style}
    >
      {src ? (
        <CroppedImage src={src} alt="" />
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          <span className="text-[10px] text-neutral-300 truncate px-1">{item.name || item.category}</span>
        </div>
      )}
    </button>
  );
}

/** Pure-render adaptive canvas. No text, no borders, only images. */
export default function OutfitCanvas({ items, onItemClick }: OutfitCanvasProps) {
  const { mains, accessories } = useMemo(() => {
    const m: ClothingItem[] = [];
    const a: ClothingItem[] = [];
    for (const item of items) {
      if (classifyGroup(item.category) === "main") m.push(item);
      else a.push(item);
    }
    return { mains: m, accessories: a };
  }, [items]);

  const accCount = accessories.length;
  const mainCount = mains.length;
  const isEmpty = items.length === 0 || items.every(it => !it.imageUrl);
  const hasMains = mainCount > 0;


  const isSoloDress = mainCount === 1 && ONE_PIECE_GROUP.has(mains[0].category) || (mains.length === 1 && (mains[0].subCategory?.includes("连衣裙") || mains[0].subCategory?.includes("连体")));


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
                  style={{ width: "min(18vw, 70px)", height: "min(18vw, 70px)" }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Core layout: 核心组左 + 配饰组右 (all scenarios) ──
  const accWidth = accCount > 0 ? 32 : 0;
  const mainWidth = 100 - accWidth;

  return (
    <div data-outfit-canvas="" className="flex justify-center h-full overflow-hidden" style={{ padding: "0.5rem 0.5rem 0 0.5rem" }}>
      <div className="h-full w-full rounded-2xl bg-neutral-100/60 overflow-hidden flex gap-1.5 p-1.5">
        {/* 左侧：核心组 */}
        <div className="rounded-2xl bg-white flex flex-col items-center justify-center overflow-hidden"
          style={{ flex: `0 0 ${mainWidth}%`, paddingTop: "min(2vh, 0.5rem)", paddingBottom: "min(2vh, 0.5rem)" }}>
          <div className="flex flex-col items-center justify-center gap-1.5 w-full h-full">
            {mains.map((item) => {
              const scale = isSoloDress ? 1.2 : 0.75;
              const pxW = Math.round(200 * scale);
              return (
                <ItemThumb
                  key={item.id}
                  item={item}
                  onClick={onItemClick}
                  style={{
                    width: `${Math.round(44 * scale)}vw`,
                    maxWidth: `${pxW}px`,
                    height: isSoloDress ? "auto" : `${Math.round(48 * scale)}vw`,
                    maxHeight: isSoloDress ? "min(50vh, 380px)" : `${Math.round(240 * scale)}px`,
                    flex: isSoloDress ? "1 1 auto" : "0 0 auto",
                  }}
                />
              );
            })}
          </div>
        </div>
        {/* 右侧：配饰组 */}
        {accCount > 0 && (
          <div className="rounded-2xl bg-white flex flex-col items-center justify-center overflow-hidden"
            style={{ flex: `0 0 ${accWidth}%` }}>
            <div className="flex flex-col items-center justify-center gap-1 w-full h-full">
              {accessories.map((item) => (
                <ItemThumb
                  key={item.id}
                  item={item}
                  onClick={onItemClick}
                  style={{
                    width: `min(60px, 16vw)`,
                    height: `min(60px, 16vw)`,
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
