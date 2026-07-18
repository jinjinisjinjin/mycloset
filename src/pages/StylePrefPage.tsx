import { useState } from "react";
import { ChevronLeft, Plus, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "@/hooks/use-toast";
import { loadProfile } from "@/lib/store";
import { saveProfileSynced } from "@/lib/profileSync";

const PRESET_TAGS = ["简约", "日系", "通勤", "街头", "复古", "甜美", "运动", "法式", "极简"];

function loadStyleTags(): string[] {
  try {
    const p = loadProfile();
    return p.styleTags || [];
  } catch { return []; }
}

function loadCustomTags(): string[] {
  try {
    const p = loadProfile();
    return p.customStyleTags || [];
  } catch { return []; }
}

export default function StylePrefPage() {
  const navigate = useNavigate();
  const [selected, setSelected] = useState<string[]>(() => loadStyleTags());
  const [customTags, setCustomTags] = useState<string[]>(() => loadCustomTags());
  const [customInput, setCustomInput] = useState("");

  const togglePreset = (tag: string) => {
    setSelected((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const toggleCustom = (tag: string) => {
    setSelected((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const addCustomTag = () => {
    const v = customInput.trim();
    if (!v) return;
    if (PRESET_TAGS.includes(v)) {
      if (!selected.includes(v)) setSelected((prev) => [...prev, v]);
      setCustomInput("");
      return;
    }
    if (customTags.includes(v)) {
      toast({ title: "该标签已存在" });
      return;
    }
    setCustomTags((prev) => [...prev, v]);
    setSelected((prev) => [...prev, v]);
    setCustomInput("");
    toast({ title: `已添加「${v}」` });
  };

  const removeCustomTag = (tag: string) => {
    setCustomTags((prev) => prev.filter((t) => t !== tag));
    setSelected((prev) => prev.filter((t) => t !== tag));
  };

  const handleSave = () => {
    const profile = loadProfile();
    saveProfileSynced({
      ...profile,
      styleTags: selected,
      customStyleTags: customTags,
    });
    toast({ title: "风格偏好已保存" });
    navigate('/profile');
  };

  return (
    <div className="app-page app-bottom-space px-4 pt-4 bg-[#F7F7F7] flex flex-col page-noscale">
      {/* Top bar */}
      <div className="flex items-center mb-4">
        <button onClick={() => navigate('/profile')} className="w-8 h-8 rounded-full bg-white flex items-center justify-center text-muted-foreground shadow-sm hover:bg-neutral-100 transition-colors relative z-10">
          <ChevronLeft size={18} />
        </button>
        <h1 className="flex-1 text-center text-base font-semibold text-foreground -ml-8 pointer-events-none">偏好风格</h1>
        <button onClick={handleSave} className="text-sm font-medium text-primary">保存</button>
      </div>

      {/* Content */}
      <div className="bg-white rounded-2xl p-4 mb-4">
        <h2 className="text-sm font-medium text-foreground mb-3">已选风格</h2>
        {selected.length === 0 ? (
          <p className="text-xs text-muted-foreground">暂未选择任何风格</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {selected.map(tag => (
              <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary">
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl p-4 mb-4">
        <h2 className="text-sm font-medium text-foreground mb-3">预设风格</h2>
        <div className="flex flex-wrap gap-2">
          {PRESET_TAGS.map(tag => (
            <button
              key={tag}
              onClick={() => togglePreset(tag)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                selected.includes(tag)
                  ? "bg-primary text-primary-foreground"
                  : "bg-neutral-100 text-muted-foreground hover:bg-neutral-200"
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl p-4 mb-4">
        <h2 className="text-sm font-medium text-foreground mb-3">自定义风格</h2>
        <div className="flex gap-2 mb-3">
          <input
            value={customInput}
            onChange={e => setCustomInput(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") addCustomTag(); }}
            placeholder="输入自定义风格"
            className="flex-1 h-9 rounded-lg bg-neutral-100 px-3 text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
          <button onClick={addCustomTag} className="w-9 h-9 rounded-lg bg-primary text-white flex items-center justify-center hover:bg-primary/90 transition-colors">
            <Plus size={16} />
          </button>
        </div>
        {customTags.length === 0 ? (
          <p className="text-xs text-muted-foreground">暂无自定义风格</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {customTags.map(tag => (
              <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground">
                {tag}
                <button onClick={() => removeCustomTag(tag)} className="ml-0.5">
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
