import { createClient } from "https://esm.sh/@supabase/supabase-js@2.110.0";
// 自动识别衣物标签 — 后端 Edge Function
//
// 安全：智谱 API Key 只存在 Supabase Secrets（ZHIPU_API_KEY），前端永不接触。
// 触发：前端 src/lib/autoTag.ts 通过 sb.functions.invoke("auto-tag-image", { body: { image } }) 调用。
// 模型：智谱 GLM-4V-Flash（免费视觉理解，OpenAI 兼容格式）。
//
// 部署：
//   supabase secrets set ZHIPU_API_KEY=你的key
//   supabase functions deploy auto-tag-image [--no-verify-jwt]
//
// 注意：图片以 dataUrl 传入，函数会原样发给智谱，不做存储。

import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ZHIPU_ENDPOINT = "https://open.bigmodel.cn/api/paas/v4/chat/completions";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SYSTEM_PROMPT = `你是一个服装识别助手。用户会上传一张已去除背景的衣物图片。
请识别图片中的单件主体衣物，并仅返回一个严格的 JSON 对象（不要使用 markdown 代码块，不要任何额外解释文字），格式如下：
{
  "category": "衣物大类，必须从列表中选择一个：外套/上衣/裤子/裙子/西装/鞋子/包/帽子/腰带/围巾/丝巾/手套/项链/耳环/手镯/戒指/发饰/墨镜/胸针/首饰/其他",
  "color": "主色调，必须从列表中选择一个：黑/白/灰/米色/卡其/红/粉/橙/黄/棕/蓝/藏青/绿/紫/军绿/牛仔蓝/条纹或格纹/多色印花",
  "style": ["风格关键词数组，可多选，例如 简约/日系/通勤/街头/复古/甜美/运动/法式/极简/美式，也可补充贴合实际的其他风格"],
  "season": ["适合季节数组，从 春/夏/秋/冬/四季 中选择"],
  "material": ["材质数组，可多选，例如 棉/亚麻/羊毛/牛仔/真丝/聚酯纤维/针织/麂皮/羽绒，也可补充其他"],
  "tags": ["描述性标签数组，包括具体品类与特征，例如 衬衫/长袖/圆领/宽松/碎花 等"]
}
规则：
1. 只识别图片中主体衣物，忽略背景与透明区域。
2. category 与 color 必须严格取自给定列表；若不确定就选最接近的，color 实在选不出返回 "其他"。
3. 若图片含多件衣物，以最大/最主体的一件为准。
4. 输出必须是合法 JSON，不要任何解释文字或代码围栏。`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  try {
    const token = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") || "")?.[1];
    if (!token) return json({ error: "请先登录后使用智能功能" }, 401);
    const auth = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: account, error: authError } = await auth.auth.getUser(token);
    if (authError || !account.user) return json({ error: "请重新登录后使用智能功能" }, 401);
    const sessionClaims = JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));
    const { data: sessionActive, error: sessionError } = await auth.rpc("is_account_session_active", { session_id: sessionClaims.session_id || null, account_id: sessionClaims.sub });
    if (sessionError || !sessionActive) return new Response(JSON.stringify({error:"登录已失效，请重新登录"}), {status:401,headers:{...corsHeaders,"Content-Type":"application/json"}});
    const apiKey = Deno.env.get("ZHIPU_API_KEY");
    if (!apiKey) {
      return json({ error: "ZHIPU_API_KEY 未配置（请到 Supabase Secrets 设置）" }, 500);
    }

    const body = await req.json().catch(() => null);
    const image: string | undefined = body?.image || body?.imageBase64;
    if (!image || typeof image !== "string") {
      return json({ error: "缺少 image 字段（图片 dataUrl）" }, 400);
    }

    const payload = {
      model: "glm-4v-flash",
      temperature: 0.2,
      max_tokens: 1024,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: "请识别这件衣物并返回 JSON。" },
            { type: "image_url", image_url: { url: image } },
          ],
        },
      ],
    };

    const resp = await fetch(ZHIPU_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    });

    if (!resp.ok) {
      const text = await resp.text();
      return json({ error: `智谱 API 错误 ${resp.status}`, detail: text }, 502);
    }

    const data = await resp.json();
    const content: string = data?.choices?.[0]?.message?.content ?? "";
    const parsed = extractJson(content);
    if (!parsed) {
      return json({ error: "无法解析模型返回的 JSON", raw: content }, 422);
    }
    return json({ tags: parsed });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** 从模型返回里尽可能解析出 JSON（兼容 ```json 围栏与多余文字） */
function extractJson(text: string): Record<string, unknown> | null {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) {
      try {
        return JSON.parse(fence[1]);
      } catch {
        /* ignore */
      }
    }
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        /* ignore */
      }
    }
    return null;
  }
}
