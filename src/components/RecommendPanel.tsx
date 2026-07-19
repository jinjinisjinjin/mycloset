import { forwardRef, useEffect, useState } from "react";
import { Check, ChevronDown, Loader2, RefreshCw, X } from "lucide-react";
import CachedImage from "@/components/CachedImage";
import type { ClothingItem } from "@/lib/store";

interface RecommendPanelProps {
  open: boolean;
  scenes: string[];
  styles: string[];
  selectedScene: string;
  selectedStyle: string;
  onSceneChange: (value: string) => void;
  onStyleChange: (value: string) => void;
  loading: boolean;
  items: ClothingItem[];
  preferencesDirty: boolean;
  onRecommend: () => void;
  onApply: () => void;
  onClose: () => void;
}

/** 与衣橱面板一致的页面内抽屉：参与主页面布局，不覆盖、不遮罩。 */
const RecommendPanel = forwardRef<HTMLDivElement, RecommendPanelProps>(function RecommendPanel({
  open,
  scenes,
  styles,
  selectedScene,
  selectedStyle,
  onSceneChange,
  onStyleChange,
  loading,
  items,
  preferencesDirty,
  onRecommend,
  onApply,
  onClose,
}, ref) {
  const [activePicker, setActivePicker] = useState<"scene" | "style" | null>(null);
  const pickerOptions = activePicker === "scene" ? scenes : styles;
  const pickerValue = activePicker === "scene" ? selectedScene : selectedStyle;

  const selectPreference = (value: string) => {
    if (activePicker === "scene") onSceneChange(value);
    if (activePicker === "style") onStyleChange(value);
    setActivePicker(null);
  };

  useEffect(() => {
    if (!open) setActivePicker(null);
  }, [open]);

  return (
    <div
      ref={ref}
      data-testid="recommend-panel"
      aria-hidden={!open}
      className={`relative flex flex-col bg-neutral-50 transition-all duration-300 ease-out ${open ? "flex-none max-h-[44vh] overflow-visible opacity-100" : "flex-[0] max-h-0 overflow-hidden opacity-0"}`}
    >
      <div className="shrink-0 bg-white/70 px-3 py-2 backdrop-blur">
        <div className="flex min-w-0 items-center gap-1">
          <h2 className="shrink-0 text-sm font-semibold text-neutral-700">搭配建议</h2>
          <button type="button" aria-label="选择场合" aria-expanded={activePicker === "scene"} onClick={() => setActivePicker(activePicker === "scene" ? null : "scene")} className={`flex h-9 w-[60px] shrink-0 items-center justify-between rounded-full border px-2 text-[11px] ${activePicker === "scene" ? "border-neutral-400 bg-neutral-100 text-neutral-800" : "border-neutral-200 bg-white text-neutral-600"}`}><span className="truncate">{selectedScene || "场合"}</span><ChevronDown size={12} className={`shrink-0 transition-transform ${activePicker === "scene" ? "rotate-180" : ""}`} /></button>
          <button type="button" aria-label="选择风格" aria-expanded={activePicker === "style"} onClick={() => setActivePicker(activePicker === "style" ? null : "style")} className={`flex h-9 w-[60px] shrink-0 items-center justify-between rounded-full border px-2 text-[11px] ${activePicker === "style" ? "border-neutral-400 bg-neutral-100 text-neutral-800" : "border-neutral-200 bg-white text-neutral-600"}`}><span className="truncate">{selectedStyle || "风格"}</span><ChevronDown size={12} className={`shrink-0 transition-transform ${activePicker === "style" ? "rotate-180" : ""}`} /></button>
          <div className="min-w-0 flex-1" />
          <button onClick={onRecommend} disabled={loading} className={`flex h-9 shrink-0 items-center justify-center gap-1 rounded-full px-2 text-[11px] font-medium disabled:opacity-50 ${preferencesDirty ? "bg-neutral-700 text-white" : "border border-neutral-200 bg-white text-neutral-500"}`}>{loading ? <Loader2 size={12} className="animate-spin" /> : preferencesDirty ? <Check size={12} /> : <RefreshCw size={12} />}{preferencesDirty ? "确定" : "换一套"}</button>
          <button onClick={onApply} disabled={loading || preferencesDirty || items.length === 0} className="h-9 shrink-0 rounded-full bg-neutral-800 px-2.5 text-[11px] font-semibold text-white disabled:opacity-40">应用</button>
          <button type="button" aria-label="关闭搭配建议" onClick={onClose} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100"><X size={15} /></button>
        </div>
      </div>

      {activePicker && (
        <>
          <button type="button" aria-label="关闭选择菜单" onClick={() => setActivePicker(null)} className="fixed inset-0 z-20 cursor-default bg-transparent" />
          <div role="listbox" aria-label={activePicker === "scene" ? "选择场合" : "选择风格"} className={`absolute bottom-full z-30 mb-1 w-36 overflow-hidden rounded-xl border border-neutral-200 bg-white p-1.5 shadow-[0_-10px_30px_rgba(0,0,0,0.14)] ${activePicker === "scene" ? "left-[76px]" : "left-[140px]"}`}>
            <div className="max-h-[200px] overflow-y-auto overscroll-contain scrollbar-hide">
            {["", ...pickerOptions].map((option) => {
              const selected = pickerValue === option;
              return <button key={option || "all"} type="button" role="option" aria-selected={selected} onClick={() => selectPreference(option)} className={`flex h-10 w-full items-center rounded-lg px-3 text-left text-xs transition-colors ${selected ? "bg-neutral-100 font-medium text-neutral-900" : "text-neutral-600 hover:bg-neutral-50"}`}><span className="mr-2 flex w-4 shrink-0 justify-center">{selected && <Check size={14} />}</span><span className="truncate">{option || "不限"}</span></button>;
            })}
            </div>
          </div>
        </>
      )}

      <div className="min-h-0 overflow-y-auto px-3 py-2">
        {loading ? (
          <div className="flex min-h-24 items-center justify-center gap-2 rounded-2xl bg-white text-neutral-500"><Loader2 size={19} className="animate-spin" /><span className="text-xs">正在翻你的衣橱…</span></div>
        ) : items.length === 0 ? (
          <div className="flex min-h-24 items-center justify-center rounded-2xl bg-white text-xs text-neutral-400">暂时没有合适的组合</div>
        ) : (
          <div className={items.length <= 3 ? `grid gap-3 ${items.length === 1 ? "grid-cols-1" : items.length === 2 ? "grid-cols-2" : "grid-cols-3"}` : "flex gap-3 overflow-x-auto pb-1 scrollbar-hide"}>
            {items.map((item) => (
              <div key={item.id} className={`${items.length > 3 ? "w-[31%] min-w-[104px] shrink-0" : items.length === 1 ? "mx-auto w-[52%]" : "min-w-0"} rounded-2xl bg-white p-2 shadow-[0_1px_8px_rgba(0,0,0,0.025)]`}>
                <div className="aspect-square overflow-hidden rounded-xl bg-neutral-50">{item.imageUrl ? <CachedImage src={item.imageUrl} originalSrc={item.imageUrl} alt={item.name || item.category} className="h-full w-full object-contain" /> : <div className="flex h-full items-center justify-center text-[10px] text-neutral-400">{item.category}</div>}</div>
                <p className="mt-1.5 truncate text-center text-[11px] text-neutral-600">{item.name || item.subCategory || item.category}</p>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
});

export default RecommendPanel;
