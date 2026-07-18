import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Eraser, Loader2, Paintbrush, RotateCcw } from "lucide-react";

interface EraseCleanupModalProps {
  imageUrl: string;
  restoreImageUrl?: string;
  currentIndex: number;
  totalCount: number;
  onApply: (dataUrl: string) => void;
  onSkip: () => void;
  onBack: () => void;
}

const BRUSH_SIZES = [24, 48, 84];

export default function EraseCleanupModal({ imageUrl, restoreImageUrl, currentIndex, totalCount, onApply, onSkip, onBack }: EraseCleanupModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef({ x: 0, y: 0 });
  const undoRef = useRef<ImageData[]>([]);
  const restoreCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [brushSize, setBrushSize] = useState(48);
  const [mode, setMode] = useState<"erase" | "restore">("erase");
  const [ready, setReady] = useState(false);
  const [undoCount, setUndoCount] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const image = new Image();
    image.onload = () => {
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0);
      const prepareRestoreLayer = (source: CanvasImageSource) => {
        const restore = document.createElement("canvas");
        restore.width = image.width;
        restore.height = image.height;
        const restoreContext = restore.getContext("2d", { willReadFrequently: true })!;
        // The pre-cutout source and raw mask have matching coordinates. Scaling
        // here also safely handles a one-pixel browser decode discrepancy.
        restoreContext.drawImage(source, 0, 0, restore.width, restore.height);
        restoreCanvasRef.current = restore;
        undoRef.current = [];
        setUndoCount(0);
        setReady(true);
      };

      if (restoreImageUrl) {
        const restoreImage = new Image();
        restoreImage.onload = () => prepareRestoreLayer(restoreImage);
        // Fall back to the cutout pixels if the retained source cannot be read.
        restoreImage.onerror = () => prepareRestoreLayer(image);
        restoreImage.src = restoreImageUrl;
      } else {
        prepareRestoreLayer(image);
      }
    };
    image.onerror = () => setReady(false);
    image.src = imageUrl;
  }, [imageUrl, restoreImageUrl]);

  const pointFromEvent = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * canvas.width / rect.width,
      y: (event.clientY - rect.top) * canvas.height / rect.height,
    };
  };

  const paintLine = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const context = canvasRef.current!.getContext("2d")!;
    context.save();
    context.lineCap = "round";
    context.lineJoin = "round";
    context.lineWidth = brushSize;
    if (mode === "erase") {
      context.globalCompositeOperation = "destination-out";
      context.strokeStyle = "rgba(0,0,0,1)";
    } else {
      context.globalCompositeOperation = "source-over";
      const pattern = restoreCanvasRef.current && context.createPattern(restoreCanvasRef.current, "no-repeat");
      if (!pattern) { context.restore(); return; }
      context.strokeStyle = pattern;
    }
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(to.x, to.y);
    context.stroke();
    context.restore();
  };

  const startDrawing = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    undoRef.current = [...undoRef.current.slice(-7), context.getImageData(0, 0, canvas.width, canvas.height)];
    setUndoCount(undoRef.current.length);
    drawingRef.current = true;
    lastPointRef.current = pointFromEvent(event);
    paintLine(lastPointRef.current, lastPointRef.current);
    canvas.setPointerCapture?.(event.pointerId);
  };

  const moveDrawing = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const point = pointFromEvent(event);
    paintLine(lastPointRef.current, point);
    lastPointRef.current = point;
  };

  const stopDrawing = () => { drawingRef.current = false; };

  const undo = () => {
    const previous = undoRef.current.pop();
    if (!previous || !canvasRef.current) return;
    canvasRef.current.getContext("2d")!.putImageData(previous, 0, 0);
    setUndoCount(undoRef.current.length);
  };

  const apply = () => {
    if (!canvasRef.current) return;
    onApply(canvasRef.current.toDataURL("image/png"));
  };

  return (
    <div className="fixed inset-0 z-[220] app-scroll-surface bg-neutral-950/75 px-3 py-4 backdrop-blur-md">
      <div className="mx-auto flex min-h-full w-full max-w-xl flex-col justify-center">
        <div className="overflow-hidden rounded-[26px] bg-white shadow-2xl">
          <header className="flex items-start justify-between gap-3 border-b px-4 py-3.5">
            <div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={onBack} className="btn-icon flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-foreground" aria-label="返回范围选择"><ArrowLeft size={17} /></button>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary"><Eraser size={17} /></span>
                <h2 className="text-base font-semibold text-neutral-900">擦除多余部分</h2>
              </div>
              <p className="mt-1.5 text-xs leading-5 text-neutral-500">用手指涂抹裙子周围误保留的衣物或杂物，不需要处理时可直接跳过。</p>
            </div>
            <span className="shrink-0 rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] text-neutral-500">{currentIndex + 1}/{totalCount}</span>
          </header>

          <div className="p-3">
            <div className="relative flex min-h-[300px] max-h-[58vh] items-center justify-center overflow-hidden rounded-2xl border bg-[linear-gradient(45deg,#eee_25%,transparent_25%),linear-gradient(-45deg,#eee_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#eee_75%),linear-gradient(-45deg,transparent_75%,#eee_75%)] bg-[length:20px_20px] bg-[position:0_0,0_10px,10px_-10px,-10px_0px]">
              {!ready && <Loader2 className="animate-spin text-neutral-400" />}
              <canvas
                ref={canvasRef}
                className="max-h-[58vh] max-w-full touch-none object-contain"
                onPointerDown={startDrawing}
                onPointerMove={moveDrawing}
                onPointerUp={stopDrawing}
                onPointerCancel={stopDrawing}
              />
            </div>

            <div className="mt-3 rounded-2xl bg-secondary/45 p-2.5">
              <div className="mb-2 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setMode("erase")} className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition ${mode === "erase" ? "bg-primary text-primary-foreground shadow-sm" : "bg-background text-muted-foreground"}`}><Eraser size={15} />擦除</button>
                <button type="button" onClick={() => setMode("restore")} className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition ${mode === "restore" ? "bg-primary text-primary-foreground shadow-sm" : "bg-background text-muted-foreground"}`}><Paintbrush size={15} />还原</button>
              </div>
              <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-neutral-500">画笔</span>
                {BRUSH_SIZES.map((size, index) => (
                  <button key={size} type="button" onClick={() => setBrushSize(size)} className={`flex h-9 w-9 items-center justify-center rounded-full border ${brushSize === size ? "border-primary bg-primary/10" : "border-border bg-background"}`} aria-label={`画笔大小 ${index + 1}`}>
                    <span className="rounded-full bg-neutral-700" style={{ width: 6 + index * 5, height: 6 + index * 5 }} />
                  </button>
                ))}
              </div>
              <button type="button" onClick={undo} disabled={undoCount === 0} className="flex h-9 items-center gap-1.5 rounded-xl border bg-white px-3 text-xs text-neutral-600 disabled:opacity-35"><RotateCcw size={14} />撤销</button>
              </div>
            </div>
          </div>

          <footer className="flex gap-2 border-t p-3">
            <button type="button" onClick={onSkip} className="h-11 flex-1 rounded-xl border text-sm font-medium text-neutral-600">无需处理，跳过</button>
            <button type="button" onClick={apply} disabled={!ready} className="h-11 flex-1 rounded-xl bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50">确认清理结果</button>
          </footer>
        </div>
      </div>
    </div>
  );
}
