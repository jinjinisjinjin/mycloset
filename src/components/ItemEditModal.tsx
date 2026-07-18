import { useState } from "react";
import { X, Plus } from "lucide-react";
import { ClothingItem, getAllCategories, CATEGORY_TAGS, loadCustomCategories, saveCustomCategories, loadCustomMaterials, saveCustomMaterials, getAllMaterials, loadCustomScenes, saveCustomScenes, getAllScenes, ALL_COLORS, COLOR_TAGS } from "@/lib/store";
import { syncUpdate } from "@/lib/sync";
import { useApp } from "@/contexts/AppContext";
import YearMonthPicker from "@/components/YearMonthPicker";
import CachedImage from "@/components/CachedImage";

interface Props {
  item: ClothingItem;
  onSave: (updated: ClothingItem) => void;
  onClose: () => void;
}

const SIZE_OPTIONS = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];
const SEASON_OPTIONS = ["夏季", "春秋", "冬季", "一年四季"];

export default function ItemEditModal({ item, onSave, onClose }: Props) {
  const { settings } = useApp();
  const [name, setName] = useState(item.name || "");
  const [category, setCategory] = useState(item.category);
  const [tags, setTags] = useState<string[]>(item.tags);
  const [price, setPrice] = useState(item.price > 0 ? String(item.price) : "");
  const [notes, setNotes] = useState(item.notes || "");
  const [link, setLink] = useState(item.purchaseLink || "");

  const [size, setSize] = useState<string[]>(item.size ? item.size.split("、") : []);
  const [material, setMaterial] = useState<string[]>(item.material ? item.material.split("、") : []);
  const [season, setSeason] = useState(item.season || "");
  const [color, setColor] = useState(item.color || "");
  const [scene, setScene] = useState<string[]>(item.scene ? item.scene.split("、") : []);
  const [purchaseDate, setPurchaseDate] = useState(item.purchaseDate || "");
  const [isSaving, setIsSaving] = useState(false);

  // 自定义输入
  const [customCatInput, setCustomCatInput] = useState("");
  const [customMatInput, setCustomMatInput] = useState("");
  const [customSceneInput, setCustomSceneInput] = useState("");
  const [showCatInput, setShowCatInput] = useState(false);
  const [showMatInput, setShowMatInput] = useState(false);
  const [showSceneInput, setShowSceneInput] = useState(false);

  const allCategories = getAllCategories();
  const allMaterials = getAllMaterials();
  const allScenes = getAllScenes();
  const availableTags = CATEGORY_TAGS[category] || [];

  const toggleTag = (tag: string) => {
    setTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);
  };

  const toggle = (arr: string[], setArr: (v: string[]) => void, val: string) => {
    setArr(arr.includes(val) ? arr.filter(v => v !== val) : [...arr, val]);
  };

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    const updated: ClothingItem = {
      ...item,
      name: name || undefined,
      category,
      tags,
      price: Number(price) || 0,
      notes: notes || undefined,
      purchaseLink: link || undefined,
      size: size.length > 0 ? size.join("、") : undefined,
      material: material.length > 0 ? material.join("、") : undefined,
      season: season || undefined,
      color: color || undefined,
      colorGroup: color ? COLOR_TAGS[color] || undefined : undefined,
      scene: scene.length > 0 ? scene.join("、") : undefined,
      purchaseDate: purchaseDate || undefined,
    };
    syncUpdate(updated).catch(() => {});
    onSave(updated);
    setIsSaving(false);
  };

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-foreground/40 backdrop-blur-sm" onClick={onClose}>
      <div className="app-scroll-surface glass-card w-[88vw] max-w-sm p-4 animate-fade-in relative max-h-[85dvh]" onClick={e => e.stopPropagation()}>
        <button onClick={onClose} className="absolute top-3 right-3 rounded-full bg-secondary p-1.5 z-10">
          <X size={16} />
        </button>

        <h3 className="text-sm font-semibold text-foreground mb-3">编辑衣物信息</h3>

        {/* Image preview */}
        <div className="aspect-[4/5] rounded-xl bg-white flex items-center justify-center overflow-hidden mb-3">
          {item.imageUrl ? (
            <CachedImage src={item.imageUrl} alt={item.name || item.category} className="w-full h-full object-contain p-1" />
          ) : (
            <span className="text-lg text-neutral-400">{item.name || item.category}</span>
          )}
        </div>

        <div className="space-y-2.5">
          {/* Name + Price */}
          <div className="flex gap-1.5">
            <input
              placeholder="单品名称"
              className="flex-1 min-w-0 rounded-lg bg-secondary/60 px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              value={name}
              onChange={e => setName(e.target.value)}
            />
            <input
              type="number"
              placeholder="¥价格"
              className="w-20 rounded-lg bg-secondary/60 px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              value={price}
              onChange={e => setPrice(e.target.value)}
            />
          </div>

          {/* ── 类别 ── */}
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <span className="text-[11px] text-foreground">类别</span>
              <button onClick={() => setShowCatInput(v => !v)}
                className="w-4 h-4 rounded-full bg-muted/30 flex items-center justify-center text-muted-foreground hover:bg-muted/60 transition-colors"
              ><Plus size={10} /></button>
            </div>
            {showCatInput && (
              <div className="flex gap-1 mb-1.5">
                <input
                  placeholder="新增类别..."
                  className="flex-1 rounded-full bg-secondary/60 px-2.5 py-1 text-[10px] outline-none"
                  value={customCatInput}
                  onChange={e => setCustomCatInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter" && customCatInput.trim()) {
                      saveCustomCategories([...loadCustomCategories(), customCatInput.trim()]);
                      setCategory(customCatInput.trim());
                      setCustomCatInput("");
                      setShowCatInput(false);
                    }
                  }}
                />
              </div>
            )}
            <div className="flex gap-1 overflow-x-auto scrollbar-hide">
              {allCategories.filter(c => c !== "全部").map(c => (
                <button
                  key={c}
                  onClick={() => { setCategory(c); setTags([]); }}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                    category === c ? "bg-muted text-foreground" : "bg-muted/20 text-muted-foreground"
                  }`}
                >{c}</button>
              ))}
            </div>
          </div>

          {/* ── Tags ── */}
          {availableTags.length > 0 && (
            <div>
              <span className="text-[11px] text-foreground mb-1 block">标签</span>
              <div className="flex flex-wrap gap-1">
                {availableTags.map(tag => (
                  <button
                    key={tag}
                    onClick={() => toggleTag(tag)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                      tags.includes(tag) ? "bg-muted text-foreground" : "bg-muted/20 text-muted-foreground"
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ── Size ── */}
          <div>
            <span className="text-[11px] text-foreground mb-1 block">尺寸</span>
            <div className="flex flex-wrap gap-1">
              {SIZE_OPTIONS.map(s => (
                <button
                  key={s}
                  onClick={() => toggle(size, setSize, s)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                    size.includes(s) ? "bg-muted text-foreground" : "bg-muted/20 text-muted-foreground"
                  }`}
                >{s}</button>
              ))}
            </div>
          </div>

          {/* ── Material ── */}
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <span className="text-[11px] text-foreground">材质</span>
              <button onClick={() => setShowMatInput(v => !v)}
                className="w-4 h-4 rounded-full bg-muted/30 flex items-center justify-center text-muted-foreground hover:bg-muted/60 transition-colors"
              ><Plus size={10} /></button>
            </div>
            {showMatInput && (
              <div className="flex gap-1 mb-1.5">
                <input
                  placeholder="新增材质..."
                  className="flex-1 rounded-full bg-secondary/60 px-2.5 py-1 text-[10px] outline-none"
                  value={customMatInput}
                  onChange={e => setCustomMatInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter" && customMatInput.trim()) {
                      saveCustomMaterials([...loadCustomMaterials(), customMatInput.trim()]);
                      setCustomMatInput("");
                      setShowMatInput(false);
                    }
                  }}
                />
              </div>
            )}
            <div className="flex flex-wrap gap-1">
              {allMaterials.map(m => (
                <button
                  key={m}
                  onClick={() => toggle(material, setMaterial, m)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                    material.includes(m) ? "bg-muted text-foreground" : "bg-muted/20 text-muted-foreground"
                  }`}
                >{m}</button>
              ))}
            </div>
          </div>

          {/* ── Season ── */}
          <div>
            <span className="text-[11px] text-foreground mb-1 block">季节</span>
            <div className="flex flex-wrap gap-1">
              {SEASON_OPTIONS.map(s => (
                <button
                  key={s}
                  onClick={() => setSeason(prev => prev === s ? "" : s)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                    season === s ? "bg-muted text-foreground" : "bg-muted/20 text-muted-foreground"
                  }`}
                >{s}</button>
              ))}
            </div>
          </div>

          {/* ── Color ── */}
          <div>
            <span className="text-[11px] text-foreground mb-1 block">主色 <span className="text-[10px] text-muted-foreground/60">选填</span></span>
            <div className="flex flex-wrap gap-1">
              {ALL_COLORS.map(c => (
                <button
                  key={c}
                  onClick={() => setColor(prev => prev === c ? "" : c)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                    color === c ? "bg-muted text-foreground" : "bg-muted/20 text-muted-foreground"
                  }`}
                >{c}</button>
              ))}
              {color && (
                <button onClick={() => setColor("")} className="text-[10px] text-muted-foreground/50 hover:text-muted-foreground">清除</button>
              )}
            </div>
          </div>

          {/* ── Scene ── */}
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <span className="text-[11px] text-foreground">场景</span>
              <button onClick={() => setShowSceneInput(v => !v)}
                className="w-4 h-4 rounded-full bg-muted/30 flex items-center justify-center text-muted-foreground hover:bg-muted/60 transition-colors"
              ><Plus size={10} /></button>
            </div>
            {showSceneInput && (
              <div className="flex gap-1 mb-1.5">
                <input
                  placeholder="新增场景..."
                  className="flex-1 rounded-full bg-secondary/60 px-2.5 py-1 text-[10px] outline-none"
                  value={customSceneInput}
                  onChange={e => setCustomSceneInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter" && customSceneInput.trim()) {
                      saveCustomScenes([...loadCustomScenes(), customSceneInput.trim()]);
                      setCustomSceneInput("");
                      setShowSceneInput(false);
                    }
                  }}
                />
              </div>
            )}
            <div className="flex flex-wrap gap-1">
              {allScenes.map(s => (
                <button
                  key={s}
                  onClick={() => toggle(scene, setScene, s)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-medium transition-colors ${
                    scene.includes(s) ? "bg-muted text-foreground" : "bg-muted/20 text-muted-foreground"
                  }`}
                >{s}</button>
              ))}
            </div>
          </div>

          {/* ── Purchase Date ── */}
          <div>
            <span className="text-[11px] text-foreground mb-1 block">购入时间</span>
            <YearMonthPicker value={purchaseDate} onChange={setPurchaseDate} />
          </div>

          {/* Purchase link */}
          <input
            placeholder="购买链接"
            className="w-full rounded-lg bg-secondary/60 px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
            value={link}
            onChange={e => setLink(e.target.value)}
          />

          {/* Notes */}
          <textarea
            placeholder="备注"
            rows={2}
            className="w-full rounded-lg bg-secondary/60 px-2.5 py-2 text-sm outline-none resize-none"
            value={notes}
            onChange={e => setNotes(e.target.value)}
          />

          <button
            onClick={handleSave}
            disabled={isSaving}
            className="w-full rounded-lg bg-primary py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {isSaving ? "保存中..." : "保存修改"}
          </button>
        </div>
      </div>
    </div>
  );
}
