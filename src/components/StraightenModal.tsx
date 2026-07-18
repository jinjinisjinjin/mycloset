import { useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { rotateImage } from "@/lib/imagePreprocess";

interface StraightenModalProps {
  imageUrl: string;
  onApply: (dataUrl: string) => void;
  onCancel: () => void;
}

/** Small-angle correction for photos that are upright but slightly tilted. */
export default function StraightenModal({ imageUrl, onApply, onCancel }: StraightenModalProps) {
  const [angle, setAngle] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleApply = async () => {
    if (Math.abs(angle) < 0.1) {
      onCancel();
      return;
    }
    setBusy(true);
    setError("");
    try {
      onApply(await rotateImage(imageUrl, angle));
    } catch (err) {
      console.error("[StraightenModal] rotate failed", err);
      setError("旋转失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm">
      <div className="w-full max-w-[560px] rounded-2xl bg-white p-4 shadow-2xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-foreground">微调衣物角度</h3>
            <p className="mt-1 text-xs text-muted-foreground">拖动滑块，让衣物中心线保持垂直</p>
          </div>
          <button
            type="button"
            onClick={() => setAngle(0)}
            className="flex items-center gap-1 rounded-lg bg-secondary px-2.5 py-1.5 text-xs text-muted-foreground"
          >
            <RotateCcw size={13} /> 重置
          </button>
        </div>

        <div className="flex h-[52vh] max-h-[520px] items-center justify-center overflow-hidden rounded-xl bg-neutral-100 p-5">
          <img
            src={imageUrl}
            alt="衣物角度预览"
            className="max-h-full max-w-full select-none object-contain transition-transform duration-75"
            style={{ transform: `rotate(${angle}deg)` }}
            draggable={false}
          />
        </div>

        <div className="mt-4">
          <div className="mb-2 flex justify-between text-xs text-muted-foreground">
            <span>-15°</span>
            <span className="font-medium text-foreground">{angle > 0 ? "+" : ""}{angle.toFixed(1)}°</span>
            <span>+15°</span>
          </div>
          <input
            type="range"
            min="-15"
            max="15"
            step="0.5"
            value={angle}
            onChange={(event) => setAngle(Number(event.target.value))}
            className="w-full accent-primary"
            aria-label="微调旋转角度"
          />
        </div>

        {error && <p className="mt-2 text-center text-xs text-destructive">{error}</p>}

        <div className="mt-4 flex gap-3">
          <button type="button" onClick={onCancel} className="h-11 flex-1 rounded-xl border text-sm font-medium">
            取消
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={busy}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            应用微调
          </button>
        </div>
      </div>
    </div>
  );
}
