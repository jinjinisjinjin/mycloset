import { useRef, useState } from "react";
import { ArrowLeft, Loader2, RotateCcw } from "lucide-react";
import { loadImageElement, perspectiveTransform } from "@/lib/imagePreprocess";

type Pt = { x: number; y: number }; // percentage 0..1 relative to displayed image

interface PerspectiveModalProps {
  imageUrl: string;
  onApply: (dataUrl: string) => void;
  onCancel: () => void;
  onBack: () => void;
  embedded?: boolean;
}

/**
 * 四点透视校正模态：用户在图片上拖动四个角对齐衣物真实四角，
 * 点击「应用拉直」用纯前端 homography 把斜拍梯形拉成平铺矩形。
 * 全程本地、免费、无依赖。
 */
export default function PerspectiveModal({ imageUrl, onApply, onCancel, onBack, embedded = false }: PerspectiveModalProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  // 初始四角放在图片内缩一点的位置，方便用户拖到衣物边角
  const [pts, setPts] = useState<Pt[]>([
    { x: 0.08, y: 0.08 },
    { x: 0.92, y: 0.08 },
    { x: 0.92, y: 0.92 },
    { x: 0.08, y: 0.92 },
  ]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const resetPoints = () => {
    setPts([
      { x: 0.08, y: 0.08 },
      { x: 0.92, y: 0.08 },
      { x: 0.92, y: 0.92 },
      { x: 0.08, y: 0.92 },
    ]);
    setError("");
  };

  const updateFromEvent = (e: React.PointerEvent) => {
    if (dragIdx === null || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    let x = (e.clientX - rect.left) / rect.width;
    let y = (e.clientY - rect.top) / rect.height;
    x = Math.max(0, Math.min(1, x));
    y = Math.max(0, Math.min(1, y));
    setPts((prev) => {
      const next = [...prev];
      next[dragIdx] = { x, y };
      return next;
    });
  };

  const handleApply = async () => {
    setBusy(true);
    setError("");
    try {
      const img = await loadImageElement(imageUrl);
      const natural = pts.map((p) => ({ x: p.x * img.width, y: p.y * img.height }));
      const out = await perspectiveTransform(imageUrl, natural);
      onApply(out);
    } catch (err) {
      console.error("[PerspectiveModal] transform failed:", err);
      setError(err instanceof Error ? err.message : "透视校正失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`${embedded ? "min-h-[100dvh]" : "fixed inset-0 z-[100] app-scroll-surface"} bg-foreground/55 px-3 py-4 backdrop-blur-md`}>
      <div className="mx-auto flex min-h-full w-full max-w-[600px] flex-col justify-center gap-3">
        <div className="overflow-hidden rounded-[26px] bg-background shadow-2xl">
          <header className="border-b px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <button type="button" onClick={onBack} className="btn-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground" aria-label="返回方向旋转"><ArrowLeft size={17} /></button>
              <h2 className="min-w-0 flex-1 text-base font-semibold text-foreground">四角透视校正</h2>
              <span className="shrink-0 rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] text-neutral-500">4/4</span>
            </div>
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">拖动四个圆点贴合衣物外缘，将斜拍形成的梯形拉直。</p>
          </header>
          <div className="flex items-stretch gap-2 px-4 py-3">
            <div className="min-w-0 flex-1 rounded-xl border border-destructive/15 bg-destructive/5 px-3 py-2.5 text-xs font-medium leading-5 text-destructive">
              衣物已经正向平铺时无需拖拽。只有斜着拍摄、画面出现梯形变形时才需要调整四角。
            </div>
            <button type="button" onClick={resetPoints} className="flex w-[76px] shrink-0 items-center justify-center gap-1 rounded-xl bg-secondary px-2 text-xs text-muted-foreground">
              <RotateCcw size={13} />重置
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-red-50 px-3 py-2 text-center text-xs text-red-600">
            {error}
          </div>
        )}

        <div className="relative overflow-hidden rounded-[24px] bg-white shadow-xl touch-none" style={{ maxWidth: 600 }}>
          <img
            src={imageUrl}
            className="w-full block select-none pointer-events-none"
            draggable={false}
          />
          <div
            ref={wrapRef}
            className="absolute inset-0"
            onPointerMove={updateFromEvent}
            onPointerUp={() => setDragIdx(null)}
            onPointerLeave={() => setDragIdx(null)}
          >
            {/* 四边形连线 */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <polygon
                points={pts.map((p) => `${p.x * 100},${p.y * 100}`).join(" ")}
                fill="hsl(var(--primary) / 0.14)"
                stroke="hsl(var(--primary))"
                strokeWidth={1.5}
              />
            </svg>
            {/* 四个可拖拽角点 */}
            {pts.map((p, i) => (
              <div
                key={i}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDragIdx(i);
                }}
                className="absolute w-6 h-6 -ml-3 -mt-3 rounded-full border-2 border-white bg-primary shadow-md cursor-grab touch-none"
                style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              />
            ))}
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 h-11 rounded-lg border border-white/30 bg-transparent text-sm font-medium text-white hover:bg-white/10 transition-colors"
          >
            跳过
          </button>
          <button
            onClick={handleApply}
            disabled={busy}
            className="flex-1 h-11 rounded-lg bg-primary text-sm font-medium text-white disabled:opacity-50 hover:bg-primary/90 transition-colors flex items-center justify-center gap-1.5"
          >
            {busy ? (
              <>
                <Loader2 size={14} className="animate-spin" /> 处理中
              </>
            ) : (
              "应用拉直"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
