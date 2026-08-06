import { useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";

interface RangeCropModalProps {
  imageUrl: string;
  onApply: (dataUrl: string) => void;
  onCancel: () => void;
  onBack: () => void;
  embedded?: boolean;
}

export default function RangeCropModal({ imageUrl, onApply, onCancel, onBack, embedded = false }: RangeCropModalProps) {
  const [crop, setCrop] = useState({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const [dragging, setDragging] = useState<null | "move" | "nw" | "ne" | "sw" | "se">(null);
  const imageWrapRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<null | { mode: "move" | "nw" | "ne" | "sw" | "se"; x: number; y: number; crop: typeof crop }>(null);

  const pointerPosition = (event: React.PointerEvent) => {
    const rect = imageWrapRef.current!.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  };

  const startDrag = (event: React.PointerEvent, mode: "move" | "nw" | "ne" | "sw" | "se") => {
    event.stopPropagation();
    const pos = pointerPosition(event);
    dragRef.current = { mode, ...pos, crop };
    setDragging(mode);
  };

  const endDrag = () => {
    dragRef.current = null;
    setDragging(null);
  };

  const moveCrop = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !imageWrapRef.current) return;
    const pos = pointerPosition(event);
    const dx = pos.x - drag.x;
    const dy = pos.y - drag.y;
    if (drag.mode === "move") {
      setCrop({ ...drag.crop, x: Math.max(0, Math.min(1 - drag.crop.w, drag.crop.x + dx)), y: Math.max(0, Math.min(1 - drag.crop.h, drag.crop.y + dy)) });
      return;
    }

    const minSize = 0.15;
    let { x, y, w, h } = drag.crop;

    if (drag.mode === "se") {
      w = Math.max(minSize, Math.min(1 - x, w + dx));
      h = Math.max(minSize, Math.min(1 - y, h + dy));
    } else if (drag.mode === "sw") {
      const maxX = x + w - minSize;
      x = Math.max(0, Math.min(maxX, x + dx));
      w = drag.crop.x + drag.crop.w - x;
    } else if (drag.mode === "ne") {
      const maxY = y + h - minSize;
      y = Math.max(0, Math.min(maxY, y + dy));
      h = drag.crop.y + drag.crop.h - y;
    } else if (drag.mode === "nw") {
      const maxX = x + w - minSize;
      x = Math.max(0, Math.min(maxX, x + dx));
      w = drag.crop.x + drag.crop.w - x;
      const maxY = y + h - minSize;
      y = Math.max(0, Math.min(maxY, y + dy));
      h = drag.crop.y + drag.crop.h - y;
    }

    setCrop({ x, y, w, h });
  };

  return (
    <div className={`${embedded ? "min-h-[100dvh]" : "fixed inset-0 z-[230] app-scroll-surface"} flex items-center justify-center bg-black/70 px-4 py-4 backdrop-blur-sm`}>
      <div className="w-full max-w-[560px] overflow-hidden rounded-[26px] bg-white shadow-2xl">
        <header className="border-b px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={onBack} className="btn-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground" aria-label="返回上传页面"><ArrowLeft size={17} /></button>
            <h3 className="min-w-0 flex-1 text-base font-semibold text-foreground">选择衣物范围</h3>
            <span className="shrink-0 rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] text-neutral-500">1/4</span>
          </div>
          <p className="mt-1.5 text-xs leading-5 text-muted-foreground">拖动蓝框，只保留需要抠图的衣物区域。</p>
        </header>
        <div className="m-3 flex h-[58vh] max-h-[560px] items-center justify-center overflow-hidden rounded-xl bg-neutral-100 p-3">
          <div ref={imageWrapRef} className="relative max-h-full max-w-full touch-none" onPointerMove={moveCrop} onPointerUp={endDrag} onPointerLeave={endDrag}>
            <img src={imageUrl} alt="衣物范围预览" className="block max-h-[54vh] max-w-full select-none object-contain" draggable={false} />
            <div
              className={`absolute cursor-move border-2 bg-blue-500/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)] transition-colors ${dragging ? "border-blue-400" : "border-blue-500"}`}
              style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }}
              onPointerDown={(event) => startDrag(event, "move")}
            >
              {/* 四角调整手柄：外层 40px 透明触控区 + 内层 18px 视觉圆点，拖拽时放大并加光环 */}
              <Handle mode="nw" dragging={dragging} onStart={startDrag} />
              <Handle mode="ne" dragging={dragging} onStart={startDrag} />
              <Handle mode="sw" dragging={dragging} onStart={startDrag} />
              <Handle mode="se" dragging={dragging} onStart={startDrag} />
            </div>
          </div>
        </div>
        <div className="flex gap-3 border-t p-3">
          <button type="button" onClick={onCancel} className="h-11 flex-1 rounded-xl border text-sm font-medium">使用整张图片</button>
          <button type="button" onClick={() => void cropImage(imageUrl, crop).then(onApply)} className="h-11 flex-1 rounded-xl bg-primary text-sm font-medium text-primary-foreground">确认范围并抠图</button>
        </div>
      </div>
    </div>
  );
}

function Handle({
  mode,
  dragging,
  onStart,
}: {
  mode: "nw" | "ne" | "sw" | "se";
  dragging: null | "move" | "nw" | "ne" | "sw" | "se";
  onStart: (event: React.PointerEvent, mode: "move" | "nw" | "ne" | "sw" | "se") => void;
}) {
  const active = dragging === mode;
  const cursorMap: Record<string, string> = {
    nw: "cursor-nw-resize",
    ne: "cursor-ne-resize",
    sw: "cursor-sw-resize",
    se: "cursor-se-resize",
  };
  const posMap: Record<string, string> = {
    nw: "-top-5 -left-5",
    ne: "-top-5 -right-5",
    sw: "-bottom-5 -left-5",
    se: "-bottom-5 -right-5",
  };
  return (
    <div
      className={`absolute ${posMap[mode]} flex h-10 w-10 items-center justify-center ${cursorMap[mode]}`}
      onPointerDown={(event) => onStart(event, mode)}
    >
      <div
        className={`h-[18px] w-[18px] rounded-full border-[2.5px] border-white bg-blue-500 shadow-md transition-transform duration-150 ${
          active ? "scale-125 bg-blue-400 ring-2 ring-blue-300/60" : ""
        }`}
      />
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
