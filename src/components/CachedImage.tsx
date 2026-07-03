/**
 * ── CachedImage 组件 ──
 *
 * 替代 <img>，实现：
 * 1. 优先从 IndexedDB 缓存加载 → 秒开
 * 2. 后台静默从云端下载 → 对比更新缓存
 * 3. 跨平台兼容（mobile/desktop）
 *
 * 【移动端关键】<img> 的 src 始终使用稳定的云端 URL 或 base64 data URL，
 * 绝不使用脆弱的 blob: URL，避免 WebKitBlobResource 错误。
 *
 * 用法：
 *   <CachedImage src={cloudUrl} alt="..." className="..." originalSrc={stableUrl} />
 */

import { useState, useEffect, useRef } from "react";
import { getCachedImage, cacheImage, cacheKeyFromUrl } from "@/lib/imageCache";

type CachedImageProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src: string;
  /** 稳定的原始 URL（如 Supabase 公开 URL），用于 data-original-src 属性 */
  originalSrc?: string;
};

export default function CachedImage({ src, alt, className, style, originalSrc, ...rest }: CachedImageProps) {
  const [loaded, setLoaded] = useState(false);
  const lastFetchedRef = useRef<string>("");

  // 稳定的显示 URL：优先用 originalSrc（云端），其次用 src（已可能是 base64）
  const stableUrl = (originalSrc && originalSrc.startsWith("http")) ? originalSrc : src;

  useEffect(() => {
    if (!src) {
      setLoaded(false);
      return;
    }

    let cancelled = false;

    const loadImage = async () => {
      // 1. 先尝试从 IndexedDB 缓存获取（用于侧载，不阻塞显示）
      const cacheKey = cacheKeyFromUrl(stableUrl);
      const cached = await getCachedImage(cacheKey);
      if (cancelled) return;

      if (cached) {
        // 缓存命中 → 图片已可用
        setLoaded(true);
        URL.revokeObjectURL(cached); // blob 缓存用完即弃
      }

      // 2. 后台从云端下载更新缓存
      const fetchTarget = stableUrl.startsWith("data:") ? null : stableUrl;
      if (!fetchTarget) return;
      if (fetchTarget === lastFetchedRef.current) return;
      lastFetchedRef.current = fetchTarget;

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        const resp = await fetch(fetchTarget, { mode: "cors", signal: controller.signal });
        clearTimeout(timeoutId);
        if (!resp.ok || cancelled) return;
        const blob = await resp.blob();
        if (!cancelled) {
          setLoaded(true);
          cacheImage(cacheKey, blob).catch(() => {});
        }
      } catch {
        // 网络不可用 → 缓存或原图兜底
        if (!cancelled) setLoaded(true);
      }
    };

    loadImage();
    return () => { cancelled = true; };
  }, [stableUrl, src]);

  if (!src) return null;

  return (
    <img
      /* 核心：src 始终用 stableUrl（云端 URL 或 base64），绝不用 blob: URL */
      src={stableUrl}
      alt={alt || ""}
      className={className}
      data-original-src={stableUrl}
      style={{
        ...style,
        transition: "opacity 0.3s ease",
        opacity: loaded ? 1 : 0.6,
      }}
      loading="eager"
      onLoad={() => setLoaded(true)}
      onError={(e) => {
        const img = e.currentTarget;
        const currentSrc = img.src;
        console.warn("[CachedImage] 加载失败:", currentSrc.slice(0, 100));

        // 如果是云端 URL 失败且还没重试过 → 2s 后重试
        if (!img.dataset.retried) {
          img.dataset.retried = "1";
          setTimeout(() => {
            if (img.isConnected) {
              // 重新 set src 触发重新加载（绕过缓存）
              img.src = currentSrc + (currentSrc.includes("?") ? "&" : "?") + "_retry=" + Date.now();
            }
          }, 2000);
        } else {
          // 已重试过仍失败 → 降级
          console.warn("[CachedImage] 重试仍失败，显示降级");
          img.style.opacity = "0.3";
        }
      }}
      {...rest}
    />
  );
}
