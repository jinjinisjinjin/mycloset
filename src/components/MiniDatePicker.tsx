import { useState, useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { loadOutfits } from "@/lib/store";

interface MiniDatePickerProps {
  year: number;
  month: number;
  onChange: (dateStr: string) => void;
  onMonthChange?: (year: number, month: number) => void;
}

/** Small inline month calendar. Dates with saved outfits get a highlighted dot. */
export default function MiniDatePicker({ year, month, onChange, onMonthChange }: MiniDatePickerProps) {
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const outfitDates = useMemo(() => {
    const records = loadOutfits();
    return new Set(records.map((r) => r.date));
  }, [year, month]);

  const dateStr = (day: number) =>
    `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  const isToday = (day: number) => dateStr(day) === todayStr;

  const goMonth = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    onMonthChange?.(d.getFullYear(), d.getMonth());
  };

  return (
    <div className="w-full">
      {/* Month nav */}
      <div className="flex items-center justify-between mb-2">
        <button
          onClick={() => goMonth(-1)}
          className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-secondary"
        >
          <ChevronLeft size={14} />
        </button>
        <span className="text-sm font-semibold">
          {year}年{month + 1}月
        </span>
        <button
          onClick={() => goMonth(1)}
          className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-secondary"
        >
          <ChevronRight size={14} />
        </button>
      </div>

      {/* Day-of-week header */}
      <div className="grid grid-cols-7 gap-1 mb-1">
        {["日", "一", "二", "三", "四", "五", "六"].map((d) => (
          <span key={d} className="text-[10px] text-muted-foreground text-center">
            {d}
          </span>
        ))}
      </div>

      {/* Day grid */}
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: firstDay }).map((_, i) => (
          <div key={`pad-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const day = i + 1;
          const ds = dateStr(day);
          const hasOutfit = outfitDates.has(ds);
          return (
            <button
              key={day}
              onClick={() => onChange(ds)}
              className={`relative w-8 h-8 rounded-full text-xs flex items-center justify-center transition-colors ${
                isToday(day)
                  ? "bg-primary text-primary-foreground font-bold"
                  : hasOutfit
                  ? "bg-primary/15 hover:bg-primary/25 font-medium"
                  : "hover:bg-secondary"
              }`}
            >
              {day}
              {hasOutfit && !isToday(day) && (
                <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-primary" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
