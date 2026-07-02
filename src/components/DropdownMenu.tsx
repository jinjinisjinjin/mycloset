import { useState, useRef, useEffect, useCallback } from "react";

interface DropdownMenuProps {
  items: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  direction?: "up" | "down" | "auto";
  triggerClassName?: string;
  customActions?: { value: string; label: string; onClick: () => void }[];
}

export default function DropdownMenu({ items, value, onChange, placeholder, direction = "up", triggerClassName, customActions }: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [renderUp, setRenderUp] = useState(direction === "up");
  const containerRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const close = useCallback(() => {
    if (closeTimer.current) return; // 防重入
    setLeaving(true);
    closeTimer.current = setTimeout(() => {
      setOpen(false);
      setLeaving(false);
      closeTimer.current = null;
    }, 120);
  }, []);

  const openMenu = useCallback(() => {
    if (direction === "auto") {
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        const midScreen = window.innerHeight * 0.45;
        setRenderUp(rect.top > midScreen);
      }
    }
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; }
    setOpen(true);
    setLeaving(false);
  }, [direction]);

  const toggle = useCallback(() => {
    if (leaving) return; // 动效关闭中忽略点击
    if (open) { close(); return; }
    openMenu();
  }, [open, leaving, close, openMenu]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        close();
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open, close]);

  const currentLabel = items.find(i => i.value === value)?.label || placeholder;
  const isPlaceholder = !value;

  return (
    <div ref={containerRef} className="relative inline-flex flex-shrink-0">
      {/* Trigger button */}
      <button
        onClick={(e) => { e.stopPropagation(); toggle(); }}
        className={triggerClassName || `w-full py-1.5 text-center text-xs outline-none cursor-pointer transition-colors ${isPlaceholder ? "text-neutral-400" : "text-foreground"}`}
      >
        {currentLabel}
      </button>

      {/* Dropdown — 左对齐按钮，避免 transform 动画覆盖 translateX */}
      {open && (
        <div
          className={`absolute left-0 z-[200] min-w-full rounded-[10px] bg-white border border-[#E0E0E0] py-1 ${
            renderUp
              ? "bottom-[calc(100%+4px)]"
              : "top-[calc(100%+4px)]"
          } ${leaving ? "animate-dropdown-out" : "animate-dropdown-in"}`}
          style={{ boxShadow: "0px 4px 12px rgba(0,0,0,0.06)", maxHeight: "260px", overflowY: "auto" }}
          onAnimationEnd={() => {
            // 关闭动画完成后确保状态正确
            if (leaving && closeTimer.current === null) {
              setOpen(false);
              setLeaving(false);
            }
          }}
        >
          {items.map(item => {
            const selected = value === item.value;
            return (
              <button
                key={item.value}
                onClick={() => { onChange(item.value); close(); }}
                className={`w-full h-[42px] px-4 text-[14px] text-left whitespace-nowrap transition-colors ${
                  selected
                    ? "bg-[#F5F0EB] text-[#1A1A1A] font-semibold"
                    : "bg-white text-[#333333] hover:bg-[#F9F9F9]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
          {customActions?.map(a => (
            <button
              key={a.value}
              onClick={() => { a.onClick(); close(); }}
              className="w-full h-[42px] px-4 text-[14px] text-left whitespace-nowrap bg-white text-[#999999] hover:bg-[#F9F9F9] transition-colors"
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
