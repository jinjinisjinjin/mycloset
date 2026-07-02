import { useRef, useEffect, useImperativeHandle, forwardRef } from "react";
import { DressingEngine } from "@/lib/dressing-engine";
import { getAvatarKey } from "@/lib/dressing-zones";

export interface DressingCanvasHandle {
  setItem: (category: string, imageUrl: string | null, metadata?: { tags?: string[]; name?: string }) => Promise<void>;
  clear: () => void;
  toDataURL: () => string;
  engine: DressingEngine | null;
}

interface Props {
  gender?: "male" | "female";
  className?: string;
  onReady?: () => void;
}

const DressingCanvas = forwardRef<DressingCanvasHandle, Props>(
  ({ gender, className = "", onReady }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const engineRef = useRef<DressingEngine | null>(null);
    const avatarKey = getAvatarKey(gender);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const engine = new DressingEngine(canvas, avatarKey);
      engineRef.current = engine;

      engine.init().then(() => {
        engine.render();
        onReady?.();
      }).catch(err => {
        console.error("[DressingCanvas] init failed:", err);
      });

      return () => {
        engine.clear();
      };
    }, [avatarKey]);

    useImperativeHandle(ref, () => ({
      async setItem(category: string, imageUrl: string | null, metadata?: { tags?: string[]; name?: string }) {
        if (!engineRef.current) return;
        await engineRef.current.setItem(category, imageUrl, metadata);
        engineRef.current.render();
      },
      clear() {
        engineRef.current?.clear();
        engineRef.current?.render();
      },
      toDataURL() {
        return engineRef.current?.toDataURL() || "";
      },
      get engine() {
        return engineRef.current;
      },
    }));

    return (
      <canvas
        ref={canvasRef}
        className={className}
        style={{ maxWidth: "100%", height: "auto" }}
      />
    );
  }
);

DressingCanvas.displayName = "DressingCanvas";
export default DressingCanvas;
