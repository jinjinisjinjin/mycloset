import { X } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { resolveImageSrc, LOCAL_PREFIX } from "@/lib/imageCache";

interface Props {
  imageUrl: string;
  alt?: string;
  onClose: () => void;
}

export default function ImageLightbox({ imageUrl, alt, onClose }: Props) {
  const [resolved, setResolved] = useState(imageUrl);
  const objUrlRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    resolveImageSrc(imageUrl).then((r) => {
      if (cancelled) return;
      if (objUrlRef.current) URL.revokeObjectURL(objUrlRef.current);
      objUrlRef.current = r.startsWith("blob:") ? r : null;
      setResolved(r.startsWith(LOCAL_PREFIX) ? "" : r);
    }).catch(() => {});
    return () => {
      cancelled = true;
      if (objUrlRef.current) {
        URL.revokeObjectURL(objUrlRef.current);
        objUrlRef.current = null;
      }
    };
  }, [imageUrl]);

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-foreground/60 backdrop-blur-md"
      onClick={onClose}
    >
      <button
        onClick={onClose}
        className="absolute top-4 right-4 rounded-full bg-background/80 p-2 z-10"
      >
        <X size={20} className="text-foreground" />
      </button>
      {resolved && (
        <img
          src={resolved}
          alt={alt || "高清大图"}
          className="max-w-[92vw] max-h-[85vh] object-contain rounded-2xl animate-fade-in"
          onClick={(e) => e.stopPropagation()}
        />
      )}
    </div>
  );
}
