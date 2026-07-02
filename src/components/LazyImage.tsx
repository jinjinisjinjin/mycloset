import { useState, useRef, useEffect, useCallback } from "react";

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
  const ref = useRef<HTMLDivElement>(null);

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

  return (
    <div ref={ref} className={`relative overflow-hidden ${className}`}>
      {/* Shimmer placeholder while not loaded */}
      {!loaded && (
        <div className="absolute inset-0 bg-secondary/30 animate-pulse rounded-[inherit]" />
      )}

      {inView && (
        <img
          src={src}
          alt={alt}
          loading={preload ? "eager" : "lazy"}
          onLoad={() => setLoaded(true)}
          className={`w-full h-full object-contain transition-opacity duration-300 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}

      {/* Placeholder when not yet in view */}
      {!inView && (
        <div className="w-full h-full bg-secondary/20 rounded-[inherit]" />
      )}
    </div>
  );
}
