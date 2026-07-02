import { X } from "lucide-react";

interface Props {
  imageUrl: string;
  alt?: string;
  onClose: () => void;
}

export default function ImageLightbox({ imageUrl, alt, onClose }: Props) {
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
      <img
        src={imageUrl}
        alt={alt || "高清大图"}
        className="max-w-[92vw] max-h-[85vh] object-contain rounded-2xl animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}
