import { useState, useRef, useEffect } from "react";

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

  const close = () => {
    setLeaving(true);
    setTimeout(() => { setOpen(false); setLeaving(false); }, 100);
  };

  const toggle = () => {
    if (open) { close(); return; }
    // auto 方向：按钮在上半屏 → 向下弹，按钮在下半屏 → 向上弹
    if (direction === "auto") {
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        const midScreen = window.innerHeight * 0.45;
        setRenderUp(rect.top > midScreen);
      }
    }
    setOpen(true); setLeaving(false);
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        close();
      }
    };
    if (open) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const currentLabel = items.find(i => i.value === value)?.label || placeholder;
  const isPlaceholder = !value;

  return (
    <div ref={containerRef} className="relative inline-flex flex-shrink-0">
      {/* Trigger button — same appearance as original select */}
      <button
        onClick={toggle}
        className={triggerClassName || `w-full py-1.5 text-center text-xs outline-none cursor-pointer transition-colors ${isPlaceholder ? "text-neutral-400" : "text-foreground"}`}
      >
        {currentLabel}
      </button>

      {/* Dropdown */}
      {open && (
        <div
          className={`absolute left-1/2 -translate-x-1/2 z-[200] min-w-full rounded-[10px] bg-white border border-[#E0E0E0] py-1 ${
            renderUp
              ? "bottom-[calc(100%+4px)]"
              : "top-[calc(100%+4px)]"
          } ${
            leaving ? "animate-dropdown-out" : "animate-dropdown-in"
          }`}
          style={{ boxShadow: "0px 4px 12px rgba(0,0,0,0.06)", maxHeight: "260px", overflowY: "auto" }}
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
