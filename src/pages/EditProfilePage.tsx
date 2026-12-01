import CachedImage from "@/components/CachedImage";
import { useState, useEffect, useRef } from "react";
import { ChevronLeft, Camera, Loader2, Plus, X, ChevronDown } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { loadProfile, type UserProfile } from "@/lib/store";
import { saveProfileSynced, loadProfileSynced, isProfilePending } from "@/lib/profileSync";
import { uploadAvatar } from "@/lib/storage";
import { toast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const MAX_NAME = 12;
const MAX_BIO = 30;

const BODY_TYPES = ["梨形", "苹果形", "H型", "沙漏型", "倒三角"] as const;
type BodyType = (typeof BODY_TYPES)[number];

const PRESET_STYLE_TAGS = ["简约", "日系", "通勤", "街头", "复古", "甜美", "运动", "法式", "极简"];

function toBodyType(value: string | undefined): BodyType | undefined {
  return BODY_TYPES.find((bodyType) => bodyType === value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function EditProfilePage() {
  const navigate = useNavigate();
  const [profile, setProfileState] = useState<UserProfile>(loadProfile);
  const [name, setName] = useState(profile.name || "小衣橱");
  const [bio, setBio] = useState(profile.bio || "");
  const [avatar, setAvatar] = useState(profile.avatarUrl || "");
  const [saving, setSaving] = useState(false);

  // 身材信息
  const [gender, setGender] = useState<"male" | "female">(profile.gender || "female");
  const [height, setHeight] = useState(profile.height);
  const [weight, setWeight] = useState(profile.weight);
  const [bodyType, setBodyType] = useState<BodyType | undefined>(toBodyType(profile.bodyType));
  const [shoulder, setShoulder] = useState<number | undefined>(profile.shoulder);
  const [bust, setBust] = useState<number | undefined>(profile.bust);
  const [waist, setWaist] = useState<number | undefined>(profile.waist);
  const [hip, setHip] = useState<number | undefined>(profile.hip);

  // 偏好风格
  const [styleTags, setStyleTags] = useState<string[]>(profile.styleTags || []);
  const [customStyleTags, setCustomStyleTags] = useState<string[]>(profile.customStyleTags || []);
  const [customStyleInput, setCustomStyleInput] = useState("");
  const [styleExpanded, setStyleExpanded] = useState(false);
  const [styleAdding, setStyleAdding] = useState(false);
  const [bodyTypeExpanded, setBodyTypeExpanded] = useState(false);

  // 云端同步：首次加载时从 Supabase 拉最新 profile
  useEffect(() => {
    let cancelled = false;
    void loadProfileSynced().then((cloud) => {
      if (!cancelled) {
        const cloudBodyType = toBodyType(cloud.bodyType);
        setProfileState(cloud);
        setName(cloud.name || "小衣橱");
        setBio(cloud.bio || "");
        setAvatar(cloud.avatarUrl || "");
        setGender(cloud.gender || "female");
        setHeight(cloud.height);
        setWeight(cloud.weight);
        setBodyType(cloudBodyType);
        setShoulder(cloud.shoulder);
        setBust(cloud.bust);
        setWaist(cloud.waist);
        setHip(cloud.hip);
        setStyleTags(cloud.styleTags || []);
        setCustomStyleTags(cloud.customStyleTags || []);
        originalName.current = cloud.name || "小衣橱";
        originalBio.current = cloud.bio || "";
        originalGender.current = cloud.gender || "female";
        originalHeight.current = cloud.height;
        originalWeight.current = cloud.weight;
        originalBodyType.current = cloudBodyType;
        originalShoulder.current = cloud.shoulder;
        originalBust.current = cloud.bust;
        originalWaist.current = cloud.waist;
        originalHip.current = cloud.hip;
        originalStyleTags.current = cloud.styleTags || [];
        originalCustomStyleTags.current = cloud.customStyleTags || [];
      }
    }).catch((error: unknown) => {
      console.warn("[EditProfile] 读取个人资料失败，继续使用本地资料:", errorMessage(error));
    });
    return () => { cancelled = true; };
  }, []);

  // Track original values to detect changes
  const originalName = useRef(profile.name || "小衣橱");
  const originalBio = useRef(profile.bio || "");
  const originalGender = useRef(profile.gender || "female");
  const originalHeight = useRef(profile.height);
  const originalWeight = useRef(profile.weight);
  const originalBodyType = useRef<BodyType | undefined>(toBodyType(profile.bodyType));
  const originalShoulder = useRef(profile.shoulder);
  const originalBust = useRef(profile.bust);
  const originalWaist = useRef(profile.waist);
  const originalHip = useRef(profile.hip);
  const originalStyleTags = useRef<string[]>(profile.styleTags || []);
  const originalCustomStyleTags = useRef<string[]>(profile.customStyleTags || []);

  const dirty = name !== originalName.current
    || bio !== originalBio.current
    || gender !== originalGender.current
    || height !== originalHeight.current
    || weight !== originalWeight.current
    || bodyType !== originalBodyType.current
    || shoulder !== originalShoulder.current
    || bust !== originalBust.current
    || waist !== originalWaist.current
    || hip !== originalHip.current
    || JSON.stringify(styleTags) !== JSON.stringify(originalStyleTags.current)
    || JSON.stringify(customStyleTags) !== JSON.stringify(originalCustomStyleTags.current);

  const [showExitDialog, setShowExitDialog] = useState(false);
  const pendingNav = useRef<(() => void) | null>(null);

  const handleBack = () => {
    (document.activeElement as HTMLElement)?.blur?.();
    if (dirty) {
      setShowExitDialog(true);
      pendingNav.current = () => navigate('/profile');
    } else {
      navigate('/profile');
    }
  };

  const handleSave = async () => {
    (document.activeElement as HTMLElement)?.blur?.();
    setSaving(true);
    try {
      let url = avatar;

    console.log("[编辑资料] 准备保存, name:", name, "bio:", bio, "avatar 长度:", avatar?.length || 0);

    // 如果头像还是 base64（用户选择了新图片但还没上传），先上传到 Storage
    if (avatar && avatar.startsWith("data:")) {
      console.log("[编辑资料] 检测到 base64 头像，开始上传...");
      const uploaded = await uploadAvatar(avatar, profile.id);
      if (uploaded) {
        url = uploaded;
        setAvatar(url);
        console.log("[编辑资料] 头像上传成功, URL:", url);
      } else {
        url = profile.avatarUrl || "";
        setAvatar(url);
        console.error("[编辑资料] 头像上传失败，上传返回空");
        toast({ title: "头像上传失败", description: "其他资料仍会保存", variant: "destructive" });
      }
    }

    const updated: UserProfile = {
      ...profile,
      name: name.trim() || "小衣橱",
      bio: bio.trim(),
      avatarUrl: url.startsWith("data:") ? "" : url,
      gender,
      height,
      weight,
      bodyType: bodyType || undefined,
      shoulder: shoulder || undefined,
      bust: bust || undefined,
      waist: waist || undefined,
      hip: hip || undefined,
      styleTags,
      customStyleTags,
    };

    console.log("[编辑资料] 调用 saveProfileSynced, avatarUrl:", updated.avatarUrl?.substring(0, 80));

      const saved = await saveProfileSynced(updated);
      setProfileState(saved);
      // 同步更新原始值，使 dirty 归零
      originalName.current = saved.name;
      originalBio.current = saved.bio;
      originalGender.current = saved.gender;
      originalHeight.current = saved.height;
      originalWeight.current = saved.weight;
      originalBodyType.current = toBodyType(saved.bodyType);
      originalShoulder.current = saved.shoulder;
      originalBust.current = saved.bust;
      originalWaist.current = saved.waist;
      originalHip.current = saved.hip;
      originalStyleTags.current = saved.styleTags || [];
      originalCustomStyleTags.current = saved.customStyleTags || [];
      console.log("[编辑资料] 保存完成");
      toast({ title: isProfilePending(saved.id) ? "资料已保存到本机，待云端同步" : "资料已保存", duration: 1500 });
    } catch (error: unknown) {
      console.error("[编辑资料] 保存失败，完整错误:", error);
      toast({ title: "保存失败", description: errorMessage(error) || "请重试", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setAvatar(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  const nameOver = name.length > MAX_NAME;
  const bioOver = bio.length > MAX_BIO;

  const addCustomStyle = () => {
    const v = customStyleInput.trim();
    if (!v) return;
    if (PRESET_STYLE_TAGS.includes(v)) {
      if (!styleTags.includes(v)) setStyleTags((prev) => [...prev, v]);
      setCustomStyleInput("");
      return;
    }
    if (customStyleTags.includes(v)) {
      toast({ title: "该标签已存在", duration: 1000 });
      return;
    }
    setCustomStyleTags((prev) => [...prev, v]);
    setStyleTags((prev) => [...prev, v]);
    setCustomStyleInput("");
    toast({ title: `已添加「${v}」`, duration: 1000 });
  };

  const removeCustomStyle = (tag: string) => {
    setCustomStyleTags((prev) => prev.filter((t) => t !== tag));
    setStyleTags((prev) => prev.filter((t) => t !== tag));
  };

  return (
    <div className="app-page app-bottom-space px-4 pt-4 bg-[#F7F7F7] flex flex-col page-noscale">
      {/* Top bar */}
      <div className="flex items-center mb-6">
        <button onClick={handleBack} className="w-8 h-8 rounded-full bg-white flex items-center justify-center text-muted-foreground shadow-sm hover:bg-neutral-100 transition-colors relative z-10">
          <ChevronLeft size={18} />
        </button>
        <h1 className="flex-1 text-center text-base font-semibold text-foreground -ml-8 pointer-events-none">编辑资料</h1>
        <button
          onClick={handleSave}
          disabled={nameOver || bioOver || saving}
          className={`text-sm font-medium flex items-center gap-1 ${nameOver || bioOver || saving ? "text-muted-foreground" : "text-primary"}`}
        >
          {saving ? <><Loader2 size={14} className="animate-spin" /> 保存中</> : "保存"}
        </button>
      </div>

      {/* Avatar */}
      <div className="flex flex-col items-center gap-2 mb-6">
        <label className="cursor-pointer">
          <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-[#E0E0E0] bg-neutral-100 shadow-sm">
            {avatar ? (
              <CachedImage src={avatar} alt="" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                {/* Rabbit SVG */}
                <svg width="72" height="72" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <circle cx="50" cy="50" r="48" fill="none" stroke="#CCC" strokeWidth="1.2" />
                  <ellipse cx="34" cy="8" rx="10" ry="18" fill="none" stroke="#CCC" strokeWidth="1.2" />
                  <ellipse cx="66" cy="8" rx="10" ry="18" fill="none" stroke="#CCC" strokeWidth="1.2" />
                  <ellipse cx="50" cy="40" rx="24" ry="22" fill="none" stroke="#CCC" strokeWidth="1.2" />
                  <circle cx="42" cy="37" r="3.5" fill="#CCC" />
                  <circle cx="43" cy="35.5" r="1.2" fill="#FFF" />
                  <circle cx="58" cy="37" r="3.5" fill="#CCC" />
                  <circle cx="59" cy="35.5" r="1.2" fill="#FFF" />
                  <path d="M48 43 L50 46 L52 43 Z" fill="none" stroke="#CCC" strokeWidth="1" strokeLinejoin="round" />
                  <path d="M44 49 Q50 53 56 49" stroke="#CCC" strokeWidth="1" fill="none" strokeLinecap="round" />
                  <ellipse cx="50" cy="70" rx="16" ry="12" fill="none" stroke="#CCC" strokeWidth="1.2" />
                  <ellipse cx="38" cy="67" rx="5" ry="4" fill="none" stroke="#CCC" strokeWidth="0.8" />
                  <ellipse cx="62" cy="67" rx="5" ry="4" fill="none" stroke="#CCC" strokeWidth="0.8" />
                </svg>
              </div>
            )}
          </div>
          <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
        </label>
        <span className="text-xs text-muted-foreground">点击更换头像</span>
      </div>

      {/* Nickname */}
      <div className="bg-white rounded-xl px-4 py-3 shadow-sm mb-3">
        <div className="flex items-center justify-between mb-1">
          <label className="text-xs text-muted-foreground">昵称</label>
          <span className={`text-[10px] ${nameOver ? "text-red-400" : "text-muted-foreground"}`}>
            {name.length}/{MAX_NAME}
          </span>
        </div>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="小衣橱"
          maxLength={MAX_NAME + 10}
          className={`w-full text-sm outline-none bg-transparent ${nameOver ? "text-red-400" : "text-foreground"}`}
        />
        {nameOver && <p className="text-[10px] text-red-400 mt-0.5">昵称最多 {MAX_NAME} 个字</p>}
      </div>

      {/* Bio */}
      <div className="bg-white rounded-xl px-4 py-3 shadow-sm">
        <div className="flex items-center justify-between mb-1">
          <label className="text-xs text-muted-foreground">个性签名</label>
          <span className={`text-[10px] ${bioOver ? "text-red-400" : "text-muted-foreground"}`}>
            {bio.length}/{MAX_BIO}
          </span>
        </div>
        <input
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="每一件衣服都值得记录"
          maxLength={MAX_BIO + 10}
          className={`w-full text-sm outline-none bg-transparent ${bioOver ? "text-red-400" : "text-foreground"}`}
        />
        {bioOver && <p className="text-[10px] text-red-400 mt-0.5">签名最多 {MAX_BIO} 个字</p>}
      </div>

      {/* ── 身材信息 ── */}
      <div className="mt-4">
        <p className="text-xs text-muted-foreground mb-2 px-1">身材信息</p>

        {/* Gender */}
        <div className="bg-white rounded-xl px-4 py-3 shadow-sm mb-3">
          <label className="text-xs text-muted-foreground mb-1 block">性别</label>
          <div className="flex gap-3">
            {(["male", "female"] as const).map((g) => (
              <button
                key={g}
                onClick={() => setGender(g)}
                className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                  gender === g ? "bg-primary text-white" : "bg-neutral-100 text-muted-foreground hover:bg-neutral-200"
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
            <label className="text-xs text-muted-foreground mb-1 block">身高</label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                value={height || ""}
                onChange={(e) => setHeight(e.target.value ? Number(e.target.value) : undefined)}
                placeholder=""
                className="w-full text-sm text-foreground outline-none bg-transparent flex-1"
              />
              <span className="text-xs text-muted-foreground">cm</span>
            </div>
          </div>
          <div className="flex-1 bg-white rounded-xl px-4 py-3 shadow-sm">
            <label className="text-xs text-muted-foreground mb-1 block">体重</label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                value={weight || ""}
                onChange={(e) => setWeight(e.target.value ? Number(e.target.value) : undefined)}
                placeholder=""
                className="w-full text-sm text-foreground outline-none bg-transparent flex-1"
              />
              <span className="text-xs text-muted-foreground">kg</span>
            </div>
          </div>
        </div>

        {/* Measurements */}
        <div className="space-y-3">
          {[
            { key: "shoulder" as const, label: "肩宽", placeholder: "", val: shoulder, set: setShoulder },
            { key: "bust" as const, label: "胸围", placeholder: "", val: bust, set: setBust },
            { key: "waist" as const, label: "腰围", placeholder: "", val: waist, set: setWaist },
            { key: "hip" as const, label: "臀围", placeholder: "", val: hip, set: setHip },
          ].map(({ key, label, placeholder, val, set }) => (
            <div key={key} className="bg-white rounded-xl px-4 py-3 shadow-sm">
              <div className="flex items-center">
                <div className="flex-1">
                  <label className="text-xs text-muted-foreground mb-1 block">{label}</label>
                  <input
                    type="number"
                    value={val || ""}
                    onChange={(e) => set(Number(e.target.value) || undefined)}
                    placeholder={placeholder}
                    className="w-full text-sm text-foreground outline-none bg-transparent"
                  />
                </div>
                <span className="text-xs text-muted-foreground">cm</span>
              </div>
            </div>
          ))}
        </div>

        {/* Body type（可折叠，选填） */}
        <div className="mt-3">
          <div className="bg-white rounded-xl px-4 py-3 shadow-sm">
            <button
              onClick={() => setBodyTypeExpanded((v) => !v)}
              className="flex w-full items-center justify-between text-left"
            >
              <span className="text-xs text-muted-foreground">
                体型
              </span>
              <ChevronDown
                size={16}
                className={`text-muted-foreground transition-transform ${bodyTypeExpanded ? "rotate-180" : ""}`}
              />
            </button>
            {!bodyTypeExpanded && (
              <div className="mt-2">
                {bodyType ? (
                  <span className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary">
                    {bodyType}
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">未选择</span>
                )}
              </div>
            )}
          </div>

          {bodyTypeExpanded && (
            <div className="mt-2">
              <div className="bg-white rounded-xl px-4 py-3 shadow-sm">
                <div className="flex flex-wrap gap-2">
                  {BODY_TYPES.map((t) => (
                    <button
                      key={t}
                      onClick={() => setBodyType(t)}
                      className={`px-3 py-1.5 rounded-full text-xs transition-colors ${
                        bodyType === t
                          ? "bg-primary text-white"
                          : "bg-neutral-100 text-muted-foreground hover:bg-neutral-200"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── 偏好风格（可折叠，选填） ── */}
      <div className="mt-4">
        <div className="bg-white rounded-xl px-4 py-3 shadow-sm">
          <button
            onClick={() => setStyleExpanded((v) => !v)}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="text-xs text-muted-foreground">
              偏好风格 <span className="text-[10px] text-muted-foreground font-normal">(选填)</span>
            </span>
            <ChevronDown
              size={16}
              className={`text-muted-foreground transition-transform ${styleExpanded ? "rotate-180" : ""}`}
            />
          </button>
          {!styleExpanded && (
            <div className="flex flex-wrap gap-2 mt-2">
              {styleTags.length === 0 ? (
                <span className="text-xs text-muted-foreground">暂未选择任何风格</span>
              ) : (
                styleTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary"
                  >
                    {tag}
                  </span>
                ))
              )}
            </div>
          )}
        </div>

        {styleExpanded && (
          <div className="mt-2">
            <div className="bg-white rounded-xl px-4 py-3 shadow-sm">
              <div className="flex flex-wrap gap-2">
                {PRESET_STYLE_TAGS.map((tag) => (
                  <button
                    key={tag}
                    onClick={() =>
                      setStyleTags((prev) =>
                        prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                      )
                    }
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                      styleTags.includes(tag)
                        ? "bg-primary text-white"
                        : "bg-neutral-100 text-muted-foreground hover:bg-neutral-200"
                    }`}
                  >
                    {tag}
                  </button>
                ))}

                {/* 已添加的自定义风格 */}
                {customStyleTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground"
                  >
                    {tag}
                    <button onClick={() => removeCustomStyle(tag)} className="ml-0.5">
                      <X size={12} />
                    </button>
                  </span>
                ))}

                {/* 加号 / 内联输入框 */}
                {styleAdding ? (
                  <input
                    autoFocus
                    value={customStyleInput}
                    onChange={(e) => setCustomStyleInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        addCustomStyle();
                        setStyleAdding(false);
                      } else if (e.key === "Escape") {
                        setStyleAdding(false);
                        setCustomStyleInput("");
                      }
                    }}
                    onBlur={() => {
                      setStyleAdding(false);
                      setCustomStyleInput("");
                    }}
                    placeholder="添加风格"
                    className="h-9 w-24 rounded-full bg-neutral-100 px-3 text-xs text-foreground outline-none placeholder:text-muted-foreground"
                  />
                ) : (
                  <button
                    onClick={() => setStyleAdding(true)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-neutral-100 text-muted-foreground transition-colors hover:bg-neutral-200"
                    aria-label="添加自定义风格"
                  >
                    <Plus size={16} />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Exit confirmation dialog */}
      <Dialog open={showExitDialog} onOpenChange={setShowExitDialog}>
        <DialogContent className="rounded-2xl max-w-xs">
          <DialogHeader>
            <DialogTitle className="text-center text-base">是否放弃修改？</DialogTitle>
            <DialogDescription className="text-center text-xs text-muted-foreground">
              你的昵称、签名或身材信息尚未保存
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-3 pt-2">
            <button
              onClick={() => {
                setShowExitDialog(false);
                setName(originalName.current);
                setBio(originalBio.current);
                setGender(originalGender.current);
                setHeight(originalHeight.current);
                setWeight(originalWeight.current);
                setBodyType(originalBodyType.current);
                setShoulder(originalShoulder.current);
                setBust(originalBust.current);
                setWaist(originalWaist.current);
                setHip(originalHip.current);
                setStyleTags(originalStyleTags.current);
                setCustomStyleTags(originalCustomStyleTags.current);
                pendingNav.current?.();
              }}
              className="flex-1 py-2.5 rounded-xl border border-[#E0E0E0] text-sm text-muted-foreground hover:bg-neutral-50 transition-colors"
            >
              放弃
            </button>
            <button
              onClick={() => { setShowExitDialog(false); pendingNav.current = null; }}
              className="flex-1 py-2.5 rounded-xl bg-primary text-white text-sm hover:bg-primary/90 transition-colors"
            >
              继续编辑
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
