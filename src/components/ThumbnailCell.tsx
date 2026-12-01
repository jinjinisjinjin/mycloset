import { resolveImageSrc } from "@/lib/imageCache";
import { useEffect, useRef, useState } from "react";

/**
 * ThumbnailCell — 缩略图显示组件
 *
 * 1. img 始终渲染（hidden 切换），避免 ref 时机问题
 * 2. data: URL 由原生事件绑定处理（避免 React onLoad 漏同步事件）
 * 3. 失败自动 2s 重试一次，两次失败后显示占位符
 * 4. 非 data: URL 自动加 ?t= 穿透缓存
 * 5. 控制台打印每一步状态
 */
export default function ThumbnailCell({
  src,
  alt = "",
  className = "w-full h-full object-cover",
  fallbackText,
  logLabel,
}: {
  src?: string;
  alt?: string;
  className?: string;
  fallbackText?: string;
  logLabel?: string;
}) {
  const [phase, setPhase] = useState<"skeleton" | "image" | "fallback">("skeleton");
  const imgRef = useRef<HTMLImageElement | null>(null);
  const retryCount = useRef(0);
  const loadId = useRef(0);

  useEffect(() => {
    if (!src) {
      console.warn((logLabel || "[ThumbnailCell]") + " 缩略图 URL 为空！");
      setPhase("fallback");
      return;
    }

    const lid = ++loadId.current;
    retryCount.current = 0;
    setPhase("skeleton");
    console.log((logLabel || "[ThumbnailCell]") + " 加载:", src.slice(0, 100));


    const MAX = 2;
    let timer: ReturnType<typeof setTimeout> | null = null;

    function tryLoad() {
      const img = imgRef.current;
      if (!img || loadId.current !== lid) return;

      let handled = false;
      function done(ok: boolean) {
        if (handled || loadId.current !== lid) return;
        handled = true;
        if (ok) {
          console.log("[ThumbnailCell] ✅ 加载成功");
          setPhase("image");
        } else {
          retryCount.current++;
          console.warn("[ThumbnailCell] ❌ 失败 (第" + retryCount.current + "次)");
          if (retryCount.current < MAX) {
            timer = setTimeout(tryLoad, 2000);
          } else {
            console.error("[ThumbnailCell] 最终失败 → 占位符");
            setPhase("fallback");
          }
        }
      }

      img.addEventListener("load", () => done(true), { once: true });
      img.addEventListener("error", () => done(false), { once: true });
      void resolveImageSrc(src!).then((url) => {
        if (loadId.current !== lid) return;
        if (url) img.src = url;
        else done(false);
      }).catch(() => done(false));

      // data: URL 可能同步完成
      if (img.complete && img.naturalWidth > 0) {
        done(true);
      }
    }

    tryLoad();
    return () => { loadId.current = 0; if (timer) clearTimeout(timer); };
  }, [src]);

  return (
    <div className="relative w-full h-full flex items-center justify-center">
      {/* 骨架屏 */}
      {phase === "skeleton" && (
        <div className="absolute inset-0 animate-pulse bg-neutral-200 rounded-xl" />
      )}

      {/* 占位符 */}
      {phase === "fallback" && (
        <div className="absolute inset-0 flex items-center justify-center bg-neutral-100/50 rounded-xl">
          <span className="text-lg">{fallbackText || "👕"}</span>
        </div>
      )}

      {/* 图片（始终存在，hidden 控制 */}
      <img
        ref={imgRef}
        alt={alt}
        className={className}
        style={{ opacity: phase === "image" ? 1 : 0, transition: "opacity 0.3s ease" }}
      />
    </div>
  );
}
