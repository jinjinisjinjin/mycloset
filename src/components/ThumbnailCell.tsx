import { useState, useEffect, useRef } from "react";
import CachedImage from "@/components/CachedImage";

/**
 * 缩略图显示组件 — 骨架屏 → 图片/降级图标
 *
 * 1. 加载中 → 浅灰骨架屏（脉冲动画）
 * 2. 5秒超时 → 降级为 👕 图标
 * 3. 加载成功 → 替换为图片
 */
export default function ThumbnailCell({
  src,
  alt = "",
  className = "w-full h-full object-cover",
  fallbackText,
}: {
  src?: string;
  alt?: string;
  className?: string;
  fallbackText?: string;
}) {
  const [status, setStatus] = useState<"loading" | "loaded" | "timeout">("loading");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!src) {
      setStatus("timeout");
      return;
    }

    setStatus("loading");
    // 5秒超时
    timerRef.current = setTimeout(() => {
      setStatus((prev) => (prev === "loading" ? "timeout" : prev));
    }, 5000);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [src]);

  const handleLoad = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setStatus("loaded");
  };

  const handleError = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setStatus("timeout");
  };

  if (status === "loading") {
    return (
      <div
        className={`animate-pulse bg-neutral-200 rounded-xl flex items-center justify-center ${className}`}
        style={{ minWidth: 40, minHeight: 40 }}
      />
    );
  }

  if (status === "timeout" || !src) {
    return (
      <div className="flex items-center justify-center w-full h-full bg-neutral-100/50 rounded-xl">
        <span className="text-lg">{fallbackText || "👕"}</span>
      </div>
    );
  }

  if (src.startsWith("data:")) {
    return (
      <img
        src={src}
        alt={alt}
        className={className}
        onLoad={handleLoad}
        onError={handleError}
      />
    );
  }

  return (
    <CachedImage
      src={src}
      alt={alt}
      className={className}
      onLoad={handleLoad}
      onError={handleError}
    />
  );
}
