#!/usr/bin/env node
// 本地快速验证脚本：不经过 Supabase，直接用智谱 GLM-4V-Flash 识别一张本地图片。
// 用途：在部署 Edge Function 之前，先确认「识别准不准」。
//
// 用法：
//   1. 在项目根目录 .env 里加上一行：ZHIPU_API_KEY=你的key
//      （或运行时 export ZHIPU_API_KEY=你的key）
//   2. node scripts/test-auto-tag.mjs 路径/到/衣服.jpg
//
// 输出：模型返回的原始 JSON + 归一化后的标签。

import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadEnv() {
  const envPath = resolve(__dirname, "..", ".env");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

loadEnv();

const apiKey = process.env.ZHIPU_API_KEY;
if (!apiKey) {
  console.error("❌ 缺少 ZHIPU_API_KEY。请放到 .env 或 export 后重试。");
  process.exit(1);
}

const imagePath = process.argv[2];
if (!imagePath) {
  console.error("用法: node scripts/test-auto-tag.mjs 路径/到/衣服.jpg");
  process.exit(1);
}

const abs = resolve(process.cwd(), imagePath);
if (!existsSync(abs)) {
  console.error("❌ 找不到图片:", abs);
  process.exit(1);
}

const ext = abs.split(".").pop()?.toLowerCase() || "jpg";
const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
const b64 = readFileSync(abs).toString("base64");
const dataUrl = `data:${mime};base64,${b64}`;

const SYSTEM_PROMPT = `你是一个服装识别助手。用户会上传一张衣物图片。
请识别图片中的单件主体衣物，并仅返回一个严格的 JSON 对象（不要使用 markdown 代码块，不要任何额外解释文字），格式如下：
{
  "category": "衣物大类，必须从列表中选择一个：外套/上衣/裤子/裙子/西装/鞋子/包/帽子/腰带/围巾/丝巾/手套/项链/耳环/手镯/戒指/发饰/墨镜/胸针/首饰/其他",
  "color": "主色调，必须从列表中选择一个：黑/白/灰/米色/卡其/红/粉/橙/黄/棕/蓝/藏青/绿/紫/军绿/牛仔蓝/条纹或格纹/多色印花",
  "style": ["风格关键词数组，可多选"],
  "season": ["适合季节数组，从 春/夏/秋/冬/四季 中选择"],
  "material": ["材质数组，可多选"],
  "tags": ["描述性标签数组，包括具体品类与特征"]
}
返回必须是合法 JSON。`;

async function main() {
  console.log("⏳ 正在调用智谱 GLM-4V-Flash 识别…");
  const t0 = Date.now();
  const resp = await fetch("https://open.bigmodel.cn/api/paas/v4/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "glm-4v-flash",
      temperature: 0.2,
      max_tokens: 1024,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: "请识别这件衣物并返回 JSON。" },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
    }),
  });

  if (!resp.ok) {
    const text = await resp.text();
    console.error(`❌ 智谱 API 错误 ${resp.status}:`, text);
    process.exit(1);
  }

  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content ?? "";
  console.log(`✅ 耗时 ${Date.now() - t0}ms\n`);

  let parsed = null;
  try {
    parsed = JSON.parse(content);
  } catch {
    const fence = content.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) {
      try { parsed = JSON.parse(fence[1]); } catch {}
    }
    if (!parsed) {
      const s = content.indexOf("{");
      const e = content.lastIndexOf("}");
      if (s >= 0 && e > s) {
        try { parsed = JSON.parse(content.slice(s, e + 1)); } catch {}
      }
    }
  }

  console.log("=== 模型原始返回 ===");
  console.log(content);
  console.log("\n=== 解析后的标签 ===");
  console.log(JSON.stringify(parsed, null, 2));
}

main().catch((e) => {
  console.error("❌ 运行出错:", e);
  process.exit(1);
});
