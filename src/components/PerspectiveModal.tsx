import { useRef, useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { loadImageElement, perspectiveTransform } from "@/lib/imagePreprocess";

type Pt = { x: number; y: number }; // percentage 0..1 relative to displayed image

interface PerspectiveModalProps {
  imageUrl: string;
  onApply: (dataUrl: string) => void;
  onCancel: () => void;
}

/**
 * 四点透视校正模态：用户在图片上拖动四个角对齐衣物真实四角，
 * 点击「应用拉直」用纯前端 homography 把斜拍梯形拉成平铺矩形。
 * 全程本地、免费、无依赖。
 */
export default function PerspectiveModal({ imageUrl, onApply, onCancel }: PerspectiveModalProps) {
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
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/70 backdrop-blur-sm">
      <div className="w-[95vw] max-w-[600px] flex flex-col gap-3">
        <div className="rounded-lg bg-white/90 px-4 py-2.5 flex items-center justify-between gap-3">
          <p className="text-[14px] text-[#333] text-center">
            拖动四个蓝点，对齐衣服的真实四角，把斜拍的梯形拉直
          </p>
          <button type="button" onClick={resetPoints} className="shrink-0 rounded-lg bg-white px-2 py-1.5 text-xs text-neutral-600 shadow-sm">
            <RotateCcw size={13} className="inline mr-1" />重置
          </button>
        </div>

        {error && (
          <div className="rounded-lg bg-red-50 px-3 py-2 text-center text-xs text-red-600">
            {error}
          </div>
        )}

        <div className="relative bg-white rounded-lg overflow-hidden touch-none" style={{ maxWidth: 600 }}>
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
                fill="rgba(37,99,235,0.15)"
                stroke="#2563eb"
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
                className="absolute w-6 h-6 -ml-3 -mt-3 rounded-full border-2 border-white bg-blue-500 shadow-md cursor-grab touch-none"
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
