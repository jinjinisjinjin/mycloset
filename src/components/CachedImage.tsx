import { useEffect, useState } from "react";
import { resolveImageSrc } from "@/lib/imageCache";

type CachedImageProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src: string;
  originalSrc?: string;
};

export default function CachedImage({ src, originalSrc, alt = "", ...props }: CachedImageProps) {
  const [resolved, setResolved] = useState("");
  const source = originalSrc || src;

  useEffect(() => {
    let cancelled = false;
    setResolved("");
    resolveImageSrc(source).then((url) => {
      if (!cancelled) setResolved(url);
    }).catch((error: unknown) => {
      console.warn("[图片] 加载失败", error instanceof Error ? error.message : "unknown");
      if (!cancelled) setResolved("");
    });
    return () => { cancelled = true; };
  }, [source]);

  return <img {...props} src={resolved || undefined} alt={alt} data-original-src={source} />;
}
