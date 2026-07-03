import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";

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
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const close = useCallback(() => {
    if (closeTimer.current) return;
    setLeaving(true);
    closeTimer.current = setTimeout(() => {
      setOpen(false);
      setLeaving(false);
      closeTimer.current = null;
    }, 120);
  }, []);

  const openMenu = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const up = rect.top > window.innerHeight * 0.45;
    setRenderUp(up);

    const menuWidth = Math.max(rect.width, 120);
    // 弹窗向左偏移，不紧贴触发按钮
    const leftOffset = -8;
    let left = rect.left + leftOffset;
    // 右侧预留固定安全边距 24px，永不贴屏
    const rightMargin = 24;
    const leftMargin = 8;
    // 右侧空间不足时向左挪，始终保留 24px 右边距
    if (left + menuWidth > window.innerWidth - rightMargin) {
      left = window.innerWidth - menuWidth - rightMargin;
    }
    // 同时保证不超出左侧
    if (left < leftMargin) {
      left = leftMargin;
    }

    const style: React.CSSProperties = {
      position: "fixed",
      left: `${left}px`,
      minWidth: `${menuWidth}px`,
      maxWidth: `${window.innerWidth - leftMargin - rightMargin}px`,
    };

    if (up) {
      // 向上弹出，防止顶部溢出
      const menuHeight = Math.min(items.length * 42 + (customActions?.length || 0) * 42 + 16, 260);
      if (rect.top - menuHeight < 8) {
        style.top = `${rect.bottom + 4}px`;
      } else {
        style.bottom = `${window.innerHeight - rect.top + 4}px`;
      }
    } else {
      // 向下弹出，防止底部溢出
      if (rect.bottom + 4 + 260 > window.innerHeight - 8) {
        style.bottom = `${window.innerHeight - rect.top + 4}px`;
      } else {
        style.top = `${rect.bottom + 4}px`;
      }
    }

    setMenuStyle(style);

    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null; }
    setOpen(true);
    setLeaving(false);
  }, [direction, renderUp, items.length, customActions?.length]);

  const toggle = useCallback(() => {
    if (leaving) return;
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

  const dropdown = open && createPortal(
    <div
      className={`z-[9999] rounded-[10px] bg-white border border-[#E0E0E0] py-1 ${
        leaving ? "animate-dropdown-out" : "animate-dropdown-in"
      }`}
      style={{
        ...menuStyle,
        boxShadow: "0px 4px 12px rgba(0,0,0,0.06)",
        maxHeight: "260px",
        overflowY: "auto",
      }}
      onAnimationEnd={() => {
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
    </div>,
    document.body
  );

  return (
    <div ref={containerRef} className="relative inline-flex flex-shrink-0">
      {/* Trigger button */}
      <button
        onClick={(e) => { e.stopPropagation(); toggle(); }}
        className={triggerClassName || `w-full py-1.5 text-center text-xs outline-none cursor-pointer transition-colors ${isPlaceholder ? "text-neutral-400" : "text-foreground"}`}
      >
        {currentLabel}
      </button>
      {dropdown}
    </div>
  );
}
