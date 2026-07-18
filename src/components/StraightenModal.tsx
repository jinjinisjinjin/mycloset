import { useRef, useState } from "react";
import { Loader2, RotateCcw, RotateCw } from "lucide-react";
import { rotateImage } from "@/lib/imagePreprocess";

interface StraightenModalProps {
  imageUrl: string;
  onApply: (dataUrl: string) => void;
  onCancel: () => void;
}

/** Small-angle correction for photos that are upright but slightly tilted. */
export default function StraightenModal({ imageUrl, onApply, onCancel }: StraightenModalProps) {
  const [workingImage, setWorkingImage] = useState(imageUrl);
  const [angle, setAngle] = useState(0);
  const [crop, setCrop] = useState({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const imageWrapRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<null | { mode: "move" | "resize"; x: number; y: number; crop: typeof crop }>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleApply = async () => {
    setBusy(true);
    setError("");
    try {
      const cropped = await cropImage(workingImage, crop);
      onApply(Math.abs(angle) < 0.1 ? cropped : await rotateImage(cropped, angle));
    } catch (err) {
      console.error("[StraightenModal] rotate failed", err);
      setError("旋转失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  const rotateQuarterTurn = async (degrees: -90 | 90) => {
    setBusy(true);
    setError("");
    try {
      setWorkingImage(await rotateImage(workingImage, degrees));
      setAngle(0);
      setCrop({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
    } catch (err) {
      console.error("[StraightenModal] quarter turn failed", err);
      setError("旋转失败，请重试");
    } finally {
      setBusy(false);
    }
  };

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
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
      <div className="w-full max-w-[560px] rounded-2xl bg-white p-4 shadow-2xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-foreground">微调衣物角度</h3>
            <p className="mt-1 text-xs text-muted-foreground">先摆正方向，再拖动蓝框选中需要抠图的有效衣物范围</p>
          </div>
          <div className="flex gap-1.5">
            <button type="button" disabled={busy} onClick={() => rotateQuarterTurn(-90)} className="flex items-center gap-1 rounded-lg bg-secondary px-2 py-1.5 text-xs text-muted-foreground disabled:opacity-50">
              <RotateCcw size={13} /> 左转90°
            </button>
            <button type="button" disabled={busy} onClick={() => rotateQuarterTurn(90)} className="flex items-center gap-1 rounded-lg bg-secondary px-2 py-1.5 text-xs text-muted-foreground disabled:opacity-50">
              <RotateCw size={13} /> 右转90°
            </button>
          </div>
        </div>

        <div className="flex h-[52vh] max-h-[520px] items-center justify-center overflow-hidden rounded-xl bg-neutral-100 p-3">
          <div ref={imageWrapRef} className="relative max-h-full max-w-full touch-none" onPointerMove={moveCrop} onPointerUp={() => { dragRef.current = null; }} onPointerLeave={() => { dragRef.current = null; }}>
            <img
              src={workingImage}
              alt="衣物角度与范围预览"
              className="block max-h-[48vh] max-w-full select-none object-contain transition-transform duration-75"
              style={{ transform: `rotate(${angle}deg)` }}
              draggable={false}
            />
            <div
              className="absolute cursor-move border-2 border-blue-500 bg-blue-500/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]"
              style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }}
              onPointerDown={(event) => { event.stopPropagation(); const pos = pointerPosition(event); dragRef.current = { mode: "move", ...pos, crop }; }}
            >
              <div
                className="absolute -bottom-3 -right-3 h-7 w-7 cursor-se-resize rounded-sm border-2 border-white bg-blue-500 shadow"
                onPointerDown={(event) => { event.stopPropagation(); const pos = pointerPosition(event); dragRef.current = { mode: "resize", ...pos, crop }; }}
              />
            </div>
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-2 flex justify-between text-xs text-muted-foreground">
            <span>-45°</span>
            <span className="font-medium text-foreground">{angle > 0 ? "+" : ""}{angle.toFixed(1)}°</span>
            <span>+45°</span>
          </div>
          <input
            type="range"
            min="-45"
            max="45"
            step="0.5"
            value={angle}
            onChange={(event) => setAngle(Number(event.target.value))}
            className="w-full accent-primary"
            aria-label="微调旋转角度"
          />
        </div>

        {error && <p className="mt-2 text-center text-xs text-destructive">{error}</p>}

        <div className="mt-4 flex gap-3">
          <button type="button" onClick={() => { setAngle(0); setWorkingImage(imageUrl); setCrop({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 }); }} className="h-11 flex-1 rounded-xl border text-sm font-medium">
            重置
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={busy}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            确认范围并开始抠图
          </button>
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
