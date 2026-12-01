import { useState, useRef, useEffect, useCallback } from "react";
import { resolveImageSrc, LOCAL_PREFIX } from "@/lib/imageCache";

interface LazyImageProps {
  src: string;
  alt?: string;
  className?: string;
  rootMargin?: string;
  /** Skip IntersectionObserver, load immediately (for above-fold content) */
  preload?: boolean;
}

/**
 * IntersectionObserver-based lazy image.
 * When `preload` is true, skips the observer and loads immediately.
 * Shows a subtle shimmer placeholder until loaded with fade-in.
 * 支持本地引用 `local://`（未登录用户图片存 IndexedDB）。
 */
export default function LazyImage({
  src,
  alt = "",
  className = "",
  rootMargin = "200px",
  preload = false,
}: LazyImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [inView, setInView] = useState(preload);
  const [resolvedSrc, setResolvedSrc] = useState<string>("");
  const ref = useRef<HTMLDivElement>(null);
  const objUrlRef = useRef<string | null>(null);

  const onVisible = useCallback(() => setInView(true), []);

  useEffect(() => {
    if (preload) return;

    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          onVisible();
          observer.disconnect();
        }
      },
      { rootMargin }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [rootMargin, onVisible, preload]);

  // 解析本地引用（local:// → IndexedDB Blob 的 ObjectURL）
  useEffect(() => {
    let cancelled = false;
    resolveImageSrc(src).then((resolved) => {
      if (cancelled) return;
      if (objUrlRef.current) URL.revokeObjectURL(objUrlRef.current);
      objUrlRef.current = resolved.startsWith("blob:") ? resolved : null;
      setResolvedSrc(resolved.startsWith(LOCAL_PREFIX) ? "" : resolved);
    }).catch(() => {});
    return () => {
      cancelled = true;
      if (objUrlRef.current) {
        URL.revokeObjectURL(objUrlRef.current);
        objUrlRef.current = null;
      }
    };
  }, [src]);

  const effectiveSrc = src.startsWith(LOCAL_PREFIX) ? resolvedSrc : (resolvedSrc || src);

  return (
    <div ref={ref} className={`relative overflow-hidden ${className}`}>
      {/* Shimmer placeholder while not loaded */}
      {!loaded && (
        <div className="absolute inset-0 bg-secondary/30 animate-pulse rounded-[inherit]" />
      )}

      {inView && effectiveSrc && (
        <img
          src={effectiveSrc}
          alt={alt}
          loading={preload ? "eager" : "lazy"}
          onLoad={() => setLoaded(true)}
          className={`w-full h-full object-contain transition-opacity duration-300 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}

      {/* Placeholder when not yet in view / 本地引用未解析 */}
      {(!inView || !effectiveSrc) && (
        <div className="w-full h-full bg-secondary/20 rounded-[inherit]" />
      )}
    </div>
  );
}
