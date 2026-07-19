import { useEffect, useCallback, useRef } from "react";
import { Loader2 } from "lucide-react";
import { resolveImageSrc, LOCAL_PREFIX } from "@/lib/imageCache";

interface CropModalProps {
  imageUrl: string;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  rect: { x: number; y: number; w: number; h: number };
  drag: "move" | "resize" | null;
  isProcessing: boolean;
  currentIndex?: number;
  totalCount?: number;
  onCropStart: (e: React.MouseEvent | React.TouchEvent) => void;
  onCropMove: (e: React.MouseEvent | React.TouchEvent) => void;
  onCropEnd: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  embedded?: boolean;
}

export default function CropModal({
  imageUrl,
  canvasRef,
  rect,
  drag,
  isProcessing,
  currentIndex = 0,
  totalCount = 1,
  onCropStart,
  onCropMove,
  onCropEnd,
  onConfirm,
  onCancel,
  embedded = false,
}: CropModalProps) {
  // 绘制裁剪画布
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // 解析本地引用（local:// → IndexedDB Blob 的 ObjectURL），否则用原 URL
    resolveImageSrc(imageUrl).then((resolvedSrc) => {
      if (resolvedSrc.startsWith(LOCAL_PREFIX)) return; // 本地缓存缺失

      const img = new Image();
      img.onload = () => {
        // 清空 + 绘制原图
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        // 半透明遮罩
        ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // 裁剪区域挖空
        ctx.clearRect(rect.x, rect.y, rect.w, rect.h);

        // 绘制裁剪区域内的图片
        ctx.drawImage(
          img,
          rect.x, rect.y, rect.w, rect.h,
          rect.x, rect.y, rect.w, rect.h
        );

        // 裁剪框边框
        ctx.strokeStyle = "#2563eb";
        ctx.lineWidth = 2.5;
        ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

        // 裁剪框角标
        ctx.fillStyle = "#2563eb";
        const sz = 8;
        [
          [rect.x - sz / 2, rect.y - sz / 2, sz, sz],
          [rect.x + rect.w - sz / 2, rect.y - sz / 2, sz, sz],
          [rect.x - sz / 2, rect.y + rect.h - sz / 2, sz, sz],
          [rect.x + rect.w - sz / 2, rect.y + rect.h - sz / 2, sz, sz],
        ].forEach(([cx, cy, sw, sh]) => {
          ctx.fillRect(cx, cy, sw, sh);
        });

        // 拖拽手柄（右下角）
        const handleSize = 24;
        ctx.fillStyle = "#2563eb";
        ctx.fillRect(
          rect.x + rect.w - handleSize / 2,
          rect.y + rect.h - handleSize / 2,
          handleSize,
          handleSize
        );
        ctx.fillStyle = "#fff";
        ctx.fillRect(
          rect.x + rect.w - handleSize / 2 + 4,
          rect.y + rect.h - handleSize / 2 + 4,
          handleSize - 8,
          handleSize - 8
        );

        if (resolvedSrc.startsWith("blob:")) URL.revokeObjectURL(resolvedSrc);
      };
      img.src = resolvedSrc;
    });
  }, [imageUrl, rect]);

  useEffect(() => { draw(); }, [draw, rect.x, rect.y, rect.w, rect.h]);

  // 用 ref 存回调，避免 effect 因函数引用变化而重建 touch listener
  const onStartRef = useRef(onCropStart);
  const onMoveRef = useRef(onCropMove);
  const onEndRef = useRef(onCropEnd);
  onStartRef.current = onCropStart;
  onMoveRef.current = onCropMove;
  onEndRef.current = onCropEnd;

  // 用原生非 passive 监听挂到 canvas，保证 touchmove 能 preventDefault 阻止页面滚动
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const touchstart = (e: TouchEvent) => {
      e.preventDefault();
      onStartRef.current(e as unknown as React.TouchEvent);
    };
    const touchmove = (e: TouchEvent) => {
      e.preventDefault();
      onMoveRef.current(e as unknown as React.TouchEvent);
    };
    const touchend = (e: TouchEvent) => {
      e.preventDefault();
      onEndRef.current();
    };

    el.addEventListener("touchstart", touchstart, { passive: false });
    el.addEventListener("touchmove", touchmove, { passive: false });
    el.addEventListener("touchend", touchend, { passive: false });

    return () => {
      el.removeEventListener("touchstart", touchstart);
      el.removeEventListener("touchmove", touchmove);
      el.removeEventListener("touchend", touchend);
    };
  }, [canvasRef]); // 稳定依赖 — 不再依赖 onCropStart/onCropMove/onCropEnd

  return (
    <div className={`${embedded ? "min-h-[100dvh]" : "fixed inset-0 z-[100] app-scroll-surface"} bg-black/70 px-2 py-4 backdrop-blur-sm`}>
      <div className="mx-auto flex min-h-full w-[95vw] max-w-[600px] flex-col justify-center gap-3">
        {/* 进度徽章 */}
        {totalCount > 1 && (
          <div className="flex justify-center">
            <span className="text-[11px] bg-white/15 text-white/70 rounded-full px-3 py-1">
              第 {currentIndex + 1}/{totalCount} 张
            </span>
          </div>
        )}

        {/* 提示区域 — 白色半透明底衬 */}
        <div className="rounded-lg bg-white/90 px-4 py-2.5 flex items-center justify-center">
          <p className="text-[14px] text-[#333] text-center">
            拖拽方框移动位置，拖拽右下角调整大小
          </p>
        </div>

        {/* 裁剪画布 */}
        <canvas
          ref={canvasRef}
          width={1024}
          height={1024}
          className="w-full max-h-[65vh] rounded-lg touch-none select-none"
          style={{ cursor: drag ? "grabbing" : "grab" }}
          onMouseDown={onCropStart}
          onMouseMove={onCropMove}
          onMouseUp={onCropEnd}
          onMouseLeave={onCropEnd}
        />

        {/* 按钮区 */}
        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 h-11 rounded-lg border border-white/30 bg-transparent text-sm font-medium text-white hover:bg-white/10 transition-colors"
          >
            跳过裁剪
          </button>
          <button
            onClick={onConfirm}
            disabled={isProcessing}
            className="flex-1 h-11 rounded-lg bg-primary text-sm font-medium text-white disabled:opacity-50 hover:bg-primary/90 transition-colors flex items-center justify-center gap-1.5"
          >
            {isProcessing ? <><Loader2 size={14} className="animate-spin" /> 处理中</> : "确认裁剪"}
          </button>
        </div>
      </div>
    </div>
  );
}
