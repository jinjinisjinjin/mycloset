// 开发验证页：上传衣服 → 本地 imgly 抠图 → 调 auto-tag-image 自动识别标签。
// 用途：在浏览器里端到端验证「AI 预填标签准不准」。生产上传流程的预填会复用同一套 autoTag。
//
// 访问：/#/dev/auto-tag （仅开发/验证用，不在导航栏暴露）
//
// ⚠️ 前置：auto-tag-image Edge Function 需已部署且 Supabase Secrets 配了 ZHIPU_API_KEY，
//    否则识别步骤会报错（页面会提示如何部署）。
//    只想快速看识别准不准、不想部署的，可改用 scripts/test-auto-tag.mjs。

import { useRef, useState } from "react";
import { processClothingImage } from "@/lib/processClothing";
import { autoTagImage, normalize, type AutoTags } from "@/lib/autoTag";

type Stage = "idle" | "processing" | "tagging" | "done" | "error";

export default function AutoTagTestPage() {
  const [stage, setStage] = useState<Stage>("idle");
  const [progress, setProgress] = useState("");
  const [original, setOriginal] = useState<string>("");
  const [transparent, setTransparent] = useState<string>("");
  const [whiteBg, setWhiteBg] = useState<string>("");
  const [raw, setRaw] = useState<Record<string, unknown> | null>(null);
  const [tags, setTags] = useState<AutoTags | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    setErrorMsg("");
    setRaw(null);
    setTags(null);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      setOriginal(dataUrl);
      // 1) 本地抠图
      setStage("processing");
      setProgress("本地 AI 抠图中…（首次会下载模型，请稍候）");
      try {
        const result = await processClothingImage(dataUrl, {
          onProgress: (s) => setProgress(`抠图：${s}`),
        });
        setTransparent(result.transparentUrl);
        setWhiteBg(result.whiteBgUrl);

        // 2) 调智谱自动识别
        setStage("tagging");
        setProgress("调用智谱 GLM-4V-Flash 识别中…");
        try {
          const t = await autoTagImage(result.transparentUrl);
          setTags(t);
          setStage("done");
          setProgress("识别完成 ✅");
        } catch (e) {
          // 多半是 Edge Function 未部署 / 未配 key
          setStage("error");
          setProgress("识别失败");
          setErrorMsg(
            (e as Error).message +
              "\n\n可能原因：auto-tag-image 函数未部署，或 Supabase Secrets 没配 ZHIPU_API_KEY。\n" +
              "快速验证可改用：node scripts/test-auto-tag.mjs 你的图片.jpg"
          );
        }
      } catch (e) {
        setStage("error");
        setProgress("抠图失败");
        setErrorMsg((e as Error).message);
      }
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="min-h-screen bg-background px-4 py-6 text-foreground">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-xl font-bold">AI 标签识别验证</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          上传衣服照片 → 本地抠图 → 智谱自动识别标签。确认识别准了，再接进正式上传流程。
        </p>

        <div className="mt-4 flex items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
            }}
          />
          <button
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            onClick={() => fileRef.current?.click()}
          >
            选择衣服图片
          </button>
          {stage !== "idle" && (
            <span className="text-xs text-muted-foreground">{progress}</span>
          )}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {original && <Preview label="原图" src={original} />}
          {transparent && <Preview label="抠图(透明)" src={transparent} />}
          {whiteBg && <Preview label="白底" src={whiteBg} />}
        </div>

        {errorMsg && (
          <pre className="mt-4 whitespace-pre-wrap rounded-lg bg-destructive/10 p-3 text-xs text-destructive">
            {errorMsg}
          </pre>
        )}

        {tags && (
          <div className="mt-6 rounded-lg border p-4">
            <h2 className="text-sm font-semibold">归一化后的标签（可直接预填到上传表单）</h2>
            <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
              <Row label="分类" value={tags.category} />
              <Row label="颜色" value={tags.color} />
              <Row label="色系" value={tags.colorGroup} />
              <Row label="风格" value={tags.style.join("、")} />
              <Row label="季节" value={tags.season.join("、")} />
              <Row label="材质" value={tags.material.join("、")} />
              <Row label="标签" value={tags.tags.join("、")} />
            </dl>

            <details className="mt-4">
              <summary className="cursor-pointer text-xs text-muted-foreground">
                查看模型原始返回
              </summary>
              <pre className="mt-2 overflow-auto rounded bg-muted p-3 text-xs">
                {JSON.stringify(raw, null, 2)}
              </pre>
            </details>
          </div>
        )}

        <p className="mt-8 text-[11px] leading-relaxed text-muted-foreground">
          说明：本页仅用于验证识别效果，不会写入衣橱。识别结果准了之后，我会把
          autoTagImage() 接到 Wardrobe.tsx 的「裁剪确认 → 分类编辑」步骤做自动预填。
        </p>
      </div>
    </div>
  );
}

function Preview({ label, src }: { label: string; src: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <img
        src={src}
        alt={label}
        className="mt-1 h-40 w-full rounded-lg border object-contain bg-[repeating-conic-gradient(#eee_0deg_90deg,#fff_90deg_180deg)]"
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value || "—"}</dd>
    </div>
  );
}
