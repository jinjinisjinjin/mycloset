/**
 * ── CachedImage 组件 ──
 *
 * 替代 <img>，实现：
 * 1. 优先从 IndexedDB 缓存加载 → 秒开
 * 2. 后台静默从云端下载 → 对比更新缓存
 * 3. 跨平台兼容（mobile/desktop）
 *
 * 用法：
 *   <CachedImage src={cloudUrl} alt="..." className="..." />
 *   支持所有标准 img 属性 (onClick, style, ...)
 */

import { useState, useEffect, useRef } from "react";
import { getCachedImage, cacheImage, cacheKeyFromUrl } from "@/lib/imageCache";

type CachedImageProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src: string;
};

export default function CachedImage({ src, alt, className, style, originalSrc, ...rest }: CachedImageProps & { originalSrc?: string }) {
  const [displayUrl, setDisplayUrl] = useState<string>("");
  const [loaded, setLoaded] = useState(false);
  const lastFetchedRef = useRef<string>("");

  useEffect(() => {
    if (!src) {
      setDisplayUrl("");
      setLoaded(false);
      return;
    }

    let cancelled = false;

    const loadImage = async () => {
      // 1. 尝试从缓存加载
      const cacheKey = cacheKeyFromUrl(src);
      const cached = await getCachedImage(cacheKey);
      if (cancelled) return;

      if (cached) {
        setDisplayUrl(cached);
        setLoaded(true);
      }

      // 2. 后台从云端下载
      if (src === lastFetchedRef.current) return;
      lastFetchedRef.current = src;

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        const resp = await fetch(src, { mode: "cors", signal: controller.signal });
        clearTimeout(timeoutId);
        if (!resp.ok || cancelled) return;
        const blob = await resp.blob();

        // 如果还没显示缓存版本，立即显示云端版本
        if (!cached && !cancelled) {
          setDisplayUrl(URL.createObjectURL(blob));
          setLoaded(true);
        }

        // 写入缓存
        cacheImage(cacheKey, blob).catch(() => {});
      } catch {
        // 网络不可用 → 保持缓存版本或无图
        if (!cached && !cancelled) {
          // 兜底：直接尝试加载原图
          setDisplayUrl(src);
          setLoaded(true);
        }
      }
    };

    loadImage();
    return () => { cancelled = true; };
  }, [src]);

  // 清理 blob URL 防止内存泄漏
  useEffect(() => {
    return () => {
      if (displayUrl && displayUrl.startsWith("blob:")) {
        URL.revokeObjectURL(displayUrl);
      }
    };
  }, [displayUrl]);

  if (!displayUrl && !src) return null;

  return (
    <img
      src={displayUrl || src}
      alt={alt || ""}
      className={className}
      data-original-src={originalSrc || src}
      style={{
        ...style,
        transition: "opacity 0.3s ease",
        opacity: loaded ? 1 : 0.4,
      }}
      loading="eager"
      onError={(e) => {
        const img = e.currentTarget;
        const url = img.src;
        console.warn("[CachedImage] 加载失败:", url);
        // 自动重试一次（2秒后）
        if (!img.dataset.retried) {
          img.dataset.retried = "1";
          setTimeout(() => { if (img.isConnected) img.src = url; }, 2000);
        }
      }}
      {...rest}
    />
  );
}
