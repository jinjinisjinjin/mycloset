import CachedImage from "@/components/CachedImage";
import { User } from "lucide-react";

interface DigitalAvatarProps {
  photoUrl?: string;
  height?: number;
  weight?: number;
  size?: "sm" | "md" | "lg" | "xl";
}

export default function DigitalAvatar({ photoUrl, height, weight, size = "md" }: DigitalAvatarProps) {
  const sizeMap = { sm: "h-32 w-24", md: "h-56 w-40", lg: "h-72 w-52", xl: "h-[60vh] w-full max-w-[280px]" };
  const iconSize = { sm: 40, md: 64, lg: 80, xl: 100 };

  return (
    <div className="flex flex-col items-center gap-1">
      <div className={`${sizeMap[size]} rounded-2xl bg-background flex items-end justify-center overflow-hidden relative`}>
        {photoUrl ? (
          <CachedImage src={photoUrl} alt="数字人形象" className="w-full h-full object-contain object-bottom" />
        ) : (
          <div className="flex flex-col items-center gap-2 text-muted-foreground">
            <User size={iconSize[size]} strokeWidth={1} />
            <span className="text-[10px]">数字人形象</span>
          </div>
        )}
      </div>
      {height && weight && (
        <p className="text-[9px] text-muted-foreground/70">{height}cm · {weight}kg</p>
      )}
    </div>
  );
}
