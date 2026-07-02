import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { loadProfile, UserProfile } from "@/lib/store";
import { saveProfileSynced } from "@/lib/profileSync";
import { toast } from "@/hooks/use-toast";

const BODY_TYPES = ["梨形", "苹果形", "H型", "沙漏型", "倒三角"] as const;
type BodyType = (typeof BODY_TYPES)[number];

interface BodyInfo {
  gender?: "male" | "female";
  height: number;
  weight: number;
  bodyType?: BodyType;
  shoulder?: number;
  bust?: number;
  waist?: number;
  hip?: number;
}

function loadBodyInfo(): BodyInfo {
  const profile = loadProfile();
  return {
    gender: profile.gender || "female",
    height: profile.height || 165,
    weight: profile.weight || 55,
    bodyType: (profile as any).bodyType,
    shoulder: (profile as any).shoulder,
    bust: (profile as any).bust,
    waist: (profile as any).waist,
    hip: (profile as any).hip,
  };
}

function saveBodyInfo(info: BodyInfo) {
  const profile = loadProfile();
  saveProfileSynced({
    ...profile,
    gender: info.gender,
    height: info.height,
    weight: info.weight,
    bodyType: info.bodyType,
    shoulder: info.shoulder,
    bust: info.bust,
    waist: info.waist,
    hip: info.hip,
  });
}

export default function BodyInfoPage() {
  const navigate = useNavigate();
  const [info, setInfo] = useState<BodyInfo>(loadBodyInfo);

  const update = (patch: Partial<BodyInfo>) => setInfo((prev) => ({ ...prev, ...patch }));

  const handleSave = () => {
    saveBodyInfo(info);
    toast({ title: "身材信息已保存" });
    navigate('/profile');
  };

  const inputClass = "w-full text-sm text-foreground outline-none bg-transparent";
  const labelClass = "text-xs text-muted-foreground mb-1 block";

  return (
    <div className="min-h-[75vh] px-4 pt-4 bg-[#F7F7F7] flex flex-col page-noscale">
      {/* Top bar */}
      <div className="flex items-center mb-4">
        <button onClick={() => navigate('/profile')} className="w-8 h-8 rounded-full bg-white flex items-center justify-center text-muted-foreground shadow-sm hover:bg-neutral-100 transition-colors relative z-10">
          <ChevronLeft size={18} />
        </button>
        <h1 className="flex-1 text-center text-base font-semibold text-foreground -ml-8 pointer-events-none">身材信息</h1>
        <button onClick={handleSave} className="text-sm font-medium text-primary">保存</button>
      </div>

      {/* Gender */}
      <div className="bg-white rounded-xl px-4 py-3 shadow-sm mb-3">
        <label className={labelClass}>性别</label>
        <div className="flex gap-3">
          {(["male", "female"] as const).map((g) => (
            <button
              key={g}
              onClick={() => update({ gender: g })}
              className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                info.gender === g ? "bg-primary text-white" : "bg-neutral-100 text-muted-foreground hover:bg-neutral-200"
              }`}
            >
              {g === "male" ? "男" : "女"}
            </button>
          ))}
        </div>
      </div>

      {/* Height / Weight */}
      <div className="flex gap-3 mb-3">
        <div className="flex-1 bg-white rounded-xl px-4 py-3 shadow-sm">
          <label className={labelClass}>身高</label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              value={info.height || ""}
              onChange={(e) => update({ height: Number(e.target.value) || 0 })}
              placeholder="165"
              className={`${inputClass} flex-1`}
            />
            <span className="text-xs text-muted-foreground">cm</span>
          </div>
        </div>
        <div className="flex-1 bg-white rounded-xl px-4 py-3 shadow-sm">
          <label className={labelClass}>体重</label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              value={info.weight || ""}
              onChange={(e) => update({ weight: Number(e.target.value) || 0 })}
              placeholder="55"
              className={`${inputClass} flex-1`}
            />
            <span className="text-xs text-muted-foreground">kg</span>
          </div>
        </div>
      </div>

      {/* Body type */}
      <div className="bg-white rounded-xl px-4 py-3 shadow-sm mb-3">
        <label className={labelClass}>体型</label>
        <div className="flex flex-wrap gap-2">
          {BODY_TYPES.map((t) => (
            <button
              key={t}
              onClick={() => update({ bodyType: t })}
              className={`px-3 py-1.5 rounded-full text-sm transition-colors ${
                info.bodyType === t
                  ? "bg-primary text-white"
                  : "bg-neutral-100 text-muted-foreground hover:bg-neutral-200"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Measurements */}
      <div className="space-y-3">
        {[
          { key: "shoulder", label: "肩宽", placeholder: "38" },
          { key: "bust", label: "胸围", placeholder: "86" },
          { key: "waist", label: "腰围", placeholder: "68" },
          { key: "hip", label: "臀围", placeholder: "92" },
        ].map(({ key, label, placeholder }) => (
          <div key={key} className="bg-white rounded-xl px-4 py-3 shadow-sm">
            <div className="flex items-center">
              <div className="flex-1">
                <label className={labelClass}>{label} <span className="text-[10px] text-muted-foreground font-normal">(选填)</span></label>
                <input
                  type="number"
                  value={(info as any)[key] || ""}
                  onChange={(e) => update({ [key]: Number(e.target.value) || undefined })}
                  placeholder={placeholder}
                  className={inputClass}
                />
              </div>
              <span className="text-xs text-muted-foreground">cm</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
