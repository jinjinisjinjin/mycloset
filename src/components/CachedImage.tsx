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
import { getCachedImage, cacheImage, cacheKeyFromUrl, resolveImageSrc, LOCAL_PREFIX } from "@/lib/imageCache";

type CachedImageProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src: string;
  /** 稳定的原始 URL（如 Supabase 公开 URL），用于 data-original-src 属性 */
  originalSrc?: string;
};

export default function CachedImage({ src, alt, className, style, originalSrc, ...rest }: CachedImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [displaySrc, setDisplaySrc] = useState<string>("");
  const lastFetchedRef = useRef<string>("");
  const objUrlRef = useRef<string | null>(null);

  // 稳定的显示 URL：优先用 originalSrc（云端），其次用 src（已可能是 base64）
  const stableUrl = (originalSrc && originalSrc.startsWith("http")) ? originalSrc : src;
  const isLocal = src.startsWith(LOCAL_PREFIX);

  useEffect(() => {
    if (!src) {
      setLoaded(false);
      setDisplaySrc("");
      return;
    }

    let cancelled = false;

    const setObj = (url: string | null) => {
      if (objUrlRef.current) URL.revokeObjectURL(objUrlRef.current);
      objUrlRef.current = url;
      setDisplaySrc(url || "");
    };

    const loadImage = async () => {
      // 本地引用：从 IndexedDB 取 Blob → ObjectURL 渲染
      if (isLocal) {
        const resolved = await resolveImageSrc(src);
        if (!cancelled) {
          if (resolved.startsWith(LOCAL_PREFIX)) {
            setLoaded(false); // 本地缓存缺失
          } else {
            setObj(resolved);
            setLoaded(true);
          }
        }
        return;
      }

      // 原有逻辑：base64 / 云端 URL
      setDisplaySrc(stableUrl);
      const cacheKey = cacheKeyFromUrl(stableUrl);
      const cached = await getCachedImage(cacheKey);
      if (cancelled) return;

      if (cached) {
        setLoaded(true);
        URL.revokeObjectURL(cached); // blob 缓存用完即弃
      }

      // 后台从云端下载更新缓存
      const fetchTarget = stableUrl.startsWith("data:") ? null : stableUrl;
      if (!fetchTarget) return;
      if (fetchTarget === lastFetchedRef.current) return;
      lastFetchedRef.current = fetchTarget;

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        let resp: Response;
        try {
          resp = await fetch(fetchTarget, { mode: "cors", signal: controller.signal });
        } finally {
          clearTimeout(timeoutId);
        }
        if (!resp.ok || cancelled) return;
        const blob = await resp.blob();
        if (!cancelled) {
          setLoaded(true);
          void cacheImage(cacheKey, blob).catch((error: unknown) => {
            console.warn(`[CachedImage] 本地缓存写入失败: ${cacheKey}`, error);
          });
        }
      } catch (error: unknown) {
        console.warn(`[CachedImage] 后台图片更新失败: ${fetchTarget}`, error);
        if (!cancelled) setLoaded(true);
      }
    };

    loadImage();
    return () => {
      cancelled = true;
      if (objUrlRef.current) {
        URL.revokeObjectURL(objUrlRef.current);
        objUrlRef.current = null;
      }
    };
  }, [stableUrl, src, isLocal]);

  if (!src) return null;
  const effectiveSrc = isLocal ? displaySrc : (displaySrc || stableUrl);
  if (!effectiveSrc) return null; // 本地引用尚未解析（避免把 local:// 当裸 src）

  return (
    <img
      src={effectiveSrc}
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

        if (!img.dataset.retried) {
          img.dataset.retried = "1";
          setTimeout(() => {
            if (img.isConnected) {
              img.src = currentSrc + (currentSrc.includes("?") ? "&" : "?") + "_retry=" + Date.now();
            }
          }, 2000);
        } else {
          console.warn("[CachedImage] 重试仍失败，显示降级");
          img.style.opacity = "0.3";
        }
      }}
      {...rest}
    />
  );
}
