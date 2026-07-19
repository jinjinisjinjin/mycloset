import { useState } from "react";
import { ArrowLeft, Loader2, RotateCcw, RotateCw } from "lucide-react";
import { rotateTransparentImage } from "@/lib/imagePreprocess";

interface StraightenModalProps {
  imageUrl: string;
  onApply: (dataUrl: string) => void;
  onCancel: () => void;
  onBack: () => void;
  embedded?: boolean;
}

/** Small-angle correction for photos that are upright but slightly tilted. */
export default function StraightenModal({ imageUrl, onApply, onCancel, onBack, embedded = false }: StraightenModalProps) {
  const [workingImage, setWorkingImage] = useState(imageUrl);
  const [angle, setAngle] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleApply = async () => {
    setBusy(true);
    setError("");
    try {
      onApply(Math.abs(angle) < 0.1 ? workingImage : await rotateTransparentImage(workingImage, angle));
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
      setWorkingImage(await rotateTransparentImage(workingImage, degrees));
      setAngle(0);
    } catch (err) {
      console.error("[StraightenModal] quarter turn failed", err);
      setError("旋转失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`${embedded ? "min-h-[100dvh]" : "fixed inset-0 z-[110] app-scroll-surface"} bg-neutral-950/75 px-3 py-4 backdrop-blur-md`}>
      <div className="mx-auto flex min-h-full w-full max-w-[560px] flex-col justify-center">
      <div className="overflow-hidden rounded-[26px] bg-white shadow-2xl">
        <header className="border-b px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={onBack} className="btn-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground" aria-label="返回手动清理"><ArrowLeft size={17} /></button>
            <h3 className="min-w-0 flex-1 text-base font-semibold text-foreground">方向旋转</h3>
            <span className="shrink-0 rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] text-neutral-500">3/4</span>
          </div>
          <p className="mt-1.5 text-xs leading-5 text-muted-foreground">将衣物调整到便于查看的方向，再进入四角透视。</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => rotateQuarterTurn(-90)} className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-secondary text-xs font-medium text-foreground disabled:opacity-50"><RotateCcw size={15} />左转90°</button>
            <button type="button" disabled={busy} onClick={() => rotateQuarterTurn(90)} className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-secondary text-xs font-medium text-foreground disabled:opacity-50"><RotateCw size={15} />右转90°</button>
          </div>
        </header>

        <div className="m-3 flex h-[48vh] max-h-[480px] items-center justify-center overflow-hidden rounded-2xl border bg-neutral-50 p-3">
          <div className="relative max-h-full max-w-full">
            <img
              src={workingImage}
              alt="衣物角度与范围预览"
              className="block max-h-[48vh] max-w-full select-none object-contain transition-transform duration-75"
              style={{ transform: `rotate(${angle}deg)` }}
              draggable={false}
            />
          </div>
        </div>

        <div className="mx-3 rounded-2xl bg-secondary/45 p-3">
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

        <div className="mt-3 flex gap-2 border-t p-3">
          <button type="button" onClick={() => { setAngle(0); setWorkingImage(imageUrl); }} className="h-11 flex-1 rounded-xl border text-sm font-medium">
            重置
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={busy}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            确认并继续
          </button>
        </div>
      </div></div>
    </div>
  );
}
