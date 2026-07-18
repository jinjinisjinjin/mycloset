import { useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";

interface RangeCropModalProps {
  imageUrl: string;
  onApply: (dataUrl: string) => void;
  onCancel: () => void;
  onBack: () => void;
}

export default function RangeCropModal({ imageUrl, onApply, onCancel, onBack }: RangeCropModalProps) {
  const [crop, setCrop] = useState({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const imageWrapRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<null | { mode: "move" | "resize"; x: number; y: number; crop: typeof crop }>(null);

  const pointerPosition = (event: React.PointerEvent) => {
    const rect = imageWrapRef.current!.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  };

  const moveCrop = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !imageWrapRef.current) return;
    const pos = pointerPosition(event);
    const dx = pos.x - drag.x;
    const dy = pos.y - drag.y;
    if (drag.mode === "move") {
      setCrop({ ...drag.crop, x: Math.max(0, Math.min(1 - drag.crop.w, drag.crop.x + dx)), y: Math.max(0, Math.min(1 - drag.crop.h, drag.crop.y + dy)) });
    } else {
      setCrop({ ...drag.crop, w: Math.max(0.15, Math.min(1 - drag.crop.x, drag.crop.w + dx)), h: Math.max(0.15, Math.min(1 - drag.crop.y, drag.crop.h + dy)) });
    }
  };

  return (
    <div className="fixed inset-0 z-[230] app-scroll-surface flex items-center justify-center bg-black/70 px-4 py-4 backdrop-blur-sm">
      <div className="w-full max-w-[560px] rounded-2xl bg-white p-4 shadow-2xl">
        <div className="flex items-start gap-2.5">
          <button type="button" onClick={onBack} className="btn-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground" aria-label="返回上传页面"><ArrowLeft size={18} /></button>
          <div><h3 className="text-base font-semibold text-foreground">第一步：选择衣物范围</h3><p className="mt-1 text-xs text-muted-foreground">拖动蓝框，只保留需要抠图的衣物区域</p></div>
        </div>
        <div className="mt-3 flex h-[58vh] max-h-[560px] items-center justify-center overflow-hidden rounded-xl bg-neutral-100 p-3">
          <div ref={imageWrapRef} className="relative max-h-full max-w-full touch-none" onPointerMove={moveCrop} onPointerUp={() => { dragRef.current = null; }} onPointerLeave={() => { dragRef.current = null; }}>
            <img src={imageUrl} alt="衣物范围预览" className="block max-h-[54vh] max-w-full select-none object-contain" draggable={false} />
            <div
              className="absolute cursor-move border-2 border-blue-500 bg-blue-500/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]"
              style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }}
              onPointerDown={(event) => { event.stopPropagation(); const pos = pointerPosition(event); dragRef.current = { mode: "move", ...pos, crop }; }}
            >
              <div className="absolute -bottom-3 -right-3 h-7 w-7 cursor-se-resize rounded-sm border-2 border-white bg-blue-500 shadow" onPointerDown={(event) => { event.stopPropagation(); const pos = pointerPosition(event); dragRef.current = { mode: "resize", ...pos, crop }; }} />
            </div>
          </div>
        </div>
        <div className="mt-4 flex gap-3">
          <button type="button" onClick={onCancel} className="h-11 flex-1 rounded-xl border text-sm font-medium">使用整张图片</button>
          <button type="button" onClick={() => void cropImage(imageUrl, crop).then(onApply)} className="h-11 flex-1 rounded-xl bg-primary text-sm font-medium text-primary-foreground">确认范围并抠图</button>
        </div>
      </div>
    </div>
  );
}

function cropImage(dataUrl: string, crop: { x: number; y: number; w: number; h: number }): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const sx = Math.round(crop.x * image.width);
      const sy = Math.round(crop.y * image.height);
      const sw = Math.max(1, Math.round(crop.w * image.width));
      const sh = Math.max(1, Math.round(crop.h * image.height));
      const canvas = document.createElement("canvas");
      canvas.width = sw;
      canvas.height = sh;
      canvas.getContext("2d")!.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
      resolve(canvas.toDataURL("image/jpeg", 0.92));
    };
    image.onerror = () => reject(new Error("范围裁剪失败"));
    image.src = dataUrl;
  });
}
