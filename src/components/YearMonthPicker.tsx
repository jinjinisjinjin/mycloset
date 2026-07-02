import { useRef, useEffect, useState, useCallback } from "react";

interface YearMonthPickerProps {
  value: string; // "YYYY-MM"
  onChange: (val: string) => void;
}

const ROW_H = 28;

export default function YearMonthPicker({ value, onChange }: YearMonthPickerProps) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const [year, month] = value
    ? value.split("-").map(Number)
    : [currentYear, currentMonth];

  const [selectedYear, setSelectedYear] = useState(year);
  const [selectedMonth, setSelectedMonth] = useState(month);

  const startYear = 1900;
  const endYear = currentYear + 50;
  const years = Array.from({ length: endYear - startYear + 1 }, (_, i) => startYear + i);

  const ms = [1,2,3,4,5,6,7,8,9,10,11,12];
  const monthTriple = [...ms, ...ms, ...ms];

  const yearRef = useRef<HTMLDivElement>(null);
  const monthRef = useRef<HTMLDivElement>(null);
  const yt = useRef<ReturnType<typeof setTimeout>>();
  const mt = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (yearRef.current) {
      const idx = years.indexOf(selectedYear);
      if (idx >= 0) yearRef.current.scrollTop = idx * ROW_H;
    }
    if (monthRef.current) {
      monthRef.current.scrollTop = (12 + selectedMonth - 1) * ROW_H;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const snapYear = useCallback((el: HTMLDivElement) => {
    const idx = Math.round(el.scrollTop / ROW_H);
    const clamped = Math.max(0, Math.min(idx, years.length - 1));
    const y = years[clamped];
    setSelectedYear(y);
    el.scrollTo({ top: clamped * ROW_H, behavior: "smooth" });
    onChange(`${y}-${String(selectedMonth).padStart(2, "0")}`);
  }, [selectedMonth, years, onChange]);

  const snapMonth = useCallback((el: HTMLDivElement) => {
    const idx = Math.round(el.scrollTop / ROW_H);
    const m = ((idx % 12) + 12) % 12 + 1;
    setSelectedMonth(m);
    if (idx < 5 || idx > 30) { el.scrollTop = (12 + m - 1) * ROW_H; }
    else { el.scrollTo({ top: idx * ROW_H, behavior: "smooth" }); }
    onChange(`${selectedYear}-${String(m).padStart(2, "0")}`);
  }, [selectedYear, onChange]);

  return (
    <div className="flex gap-1 flex-1 min-w-0" style={{ height: ROW_H }}>
      {/* Year */}
      <div className="relative flex-1 overflow-hidden">
        <div ref={yearRef} className="h-full overflow-y-auto scrollbar-hide"
          style={{ scrollSnapType: "y mandatory" }}
          onScroll={() => { clearTimeout(yt.current); yt.current = setTimeout(() => yearRef.current && snapYear(yearRef.current), 100); }}>
          {years.map(y => (
            <div key={y} className="flex items-center justify-center" style={{ height: ROW_H, scrollSnapAlign: "center" }}>
              <span className={`text-[11px] font-medium ${y === selectedYear ? "text-foreground" : "text-muted-foreground/25"}`}>{y}年</span>
            </div>
          ))}
        </div>
      </div>
      {/* Month */}
      <div className="relative flex-1 overflow-hidden">
        <div ref={monthRef} className="h-full overflow-y-auto scrollbar-hide"
          style={{ scrollSnapType: "y mandatory" }}
          onScroll={() => { clearTimeout(mt.current); mt.current = setTimeout(() => monthRef.current && snapMonth(monthRef.current), 100); }}>
          {monthTriple.map((m, i) => (
            <div key={i} className="flex items-center justify-center" style={{ height: ROW_H, scrollSnapAlign: "center" }}>
              <span className={`text-[11px] font-medium ${m === selectedMonth ? "text-foreground" : "text-muted-foreground/25"}`}>{m}月</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
