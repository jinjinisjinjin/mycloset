import { createClient } from "https://esm.sh/@supabase/supabase-js@2.110.0";
// AI 推荐穿搭 — 后端 Edge Function
//
// 安全：智谱 API Key 只存在 Supabase Secrets（ZHIPU_API_KEY），前端永不接触。
// 触发：前端 src/lib/recommendOutfit.ts 通过 sb.functions.invoke("recommend-outfit", { body }) 调用。
// 模型：智谱 GLM-4-Flash（免费文本模型，OpenAI 兼容格式）。
//
// 设计：
//  - 前端把「衣橱标签摘要 + 天气 + 场合 + 风格偏好」传过来。
//  - 函数要求模型只从衣橱已有 id 中选，绝不编造；返回 { ids, reason }。
//  - 前端用 ids 映射回本地 ClothingItem 渲染推荐卡片。
//  - 旧规则（store.ts recommendOutfit）作为前端兜底，本函数只负责「真 AI」一层。

import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ZHIPU_ENDPOINT = "https://open.bigmodel.cn/api/paas/v4/chat/completions";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SYSTEM_PROMPT = `你是一个专业的个人穿搭顾问。

用户会提供：
1. 衣橱清单：每件含 id、品类 category、颜色 color、季节 season、材质 material、标签 tags、名称 name
2. 当前天气：温度 temp（摄氏度）、天气描述 weather
3. 场合 scene（如 通勤 / 约会 / 运动 / 休闲 / 聚会 / 旅行 / 宅家，可能为空）
4. 风格偏好 preference（如 简约 / 日系 / 复古 / 甜美 / 运动 / 法式 / 极简 / 美式，可能为空）

请据此推荐一套协调的搭配。规则：
- 从衣橱中挑选单品组成一套（通常 2-5 件：上装+下装，或连体单品；冷天加外套/厚鞋，按需加配饰）
- garmentRole 是强制穿搭槽位。bottom（裤子/半身裙）最多一件；onePiece（连衣裙/连体裤）与 top、bottom 互斥；outer、shoes 各最多一件；accessory 最多两件
- 颜色协调、风格统一、符合场合
- 按温度选厚薄：temp≥28 选轻薄/少件；15-28 适中；<15 选厚实/多层
- 必须只从给定衣橱里选，返回的 id 必须来自清单，绝不编造清单外的 id
- 输出严格 JSON（不要 markdown 代码块、不要任何解释文字）：
{ "ids": ["衣橱中某件的 id", ...], "reason": "一句话中文说明为什么这么搭" }
- ids 数量建议 2-5。绝不能同时选择裤子和裙子，绝不能让连衣裙与裤子或半身裙同时出现`;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** 从模型返回里提取 JSON（兼容裸 JSON 与 markdown 代码块） */
function extractJson(text: string): Record<string, unknown> | null {
  if (!text) return null;
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1] : text;
  try {
    return JSON.parse(candidate.trim());
  } catch {
    const objMatch = candidate.match(/\{[\s\S]*\}/);
    if (objMatch) {
      try {
        return JSON.parse(objMatch[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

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
    const wardrobe = body?.wardrobe;
    if (!Array.isArray(wardrobe) || wardrobe.length === 0) {
      return json({ error: "缺少 wardrobe 清单（数组）" }, 400);
    }
    const temp = Number(body?.temp ?? 22);
    const weather = String(body?.weather ?? "");
    const scene = String(body?.scene ?? "");
    const preference = String(body?.preference ?? "");

    const userContent =
      `衣橱清单：\n${JSON.stringify(wardrobe)}\n\n` +
      `当前天气：温度 ${temp}°C，${weather || "未知"}\n` +
      `场合：${scene || "无特别场合"}\n` +
      `风格偏好：${preference || "无特别偏好"}\n\n` +
      `请推荐一套搭配，只返回 JSON。`;

    const payload = {
      model: "glm-4-flash",
      temperature: 0.6,
      max_tokens: 800,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
    };

    const resp = await fetch(ZHIPU_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    });
    const raw = await resp.json();
    const content: string = raw?.choices?.[0]?.message?.content ?? "";

    const parsed = extractJson(content);
    if (!parsed || !Array.isArray(parsed.ids)) {
      return json(
        { error: "模型返回格式异常", detail: content.slice(0, 500) },
        502,
      );
    }

    // 校验 ids 都在衣橱内，防止模型幻觉
    const validIds = new Set(wardrobe.map((w: { id?: string }) => w.id));
    const ids = (parsed.ids as string[])
      .filter((id) => validIds.has(id))
      .slice(0, 6);

    return json({ ids, reason: String(parsed.reason ?? "") });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return json({ error: msg }, 500);
  }
});
