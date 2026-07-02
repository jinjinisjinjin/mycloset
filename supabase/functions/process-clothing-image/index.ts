import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Old categories for frontend compatibility
const CATEGORIES = ["外套", "上衣", "裤子", "裙子", "鞋子", "包包", "帽子", "腰带", "围巾/丝巾/手套", "耳环发饰"];

// New DB enum values
const DB_CATEGORIES = ["上衣", "下装", "外套", "鞋", "配饰"];
const DB_SUB_CATEGORIES = [
  "T恤", "衬衫", "背心", "毛衣", "卫衣", "针织衫", "打底衫", "马甲", "Polo衫",
  "牛仔裤", "休闲裤", "运动裤", "短裤", "阔腿裤", "西裤", "紧身裤", "工装裤",
  "短裙", "半身裙", "长裙", "连衣裙", "百褶裙", "A字裙",
  "羽绒服", "大衣", "风衣", "夹克", "棉服", "西装", "皮衣", "冲锋衣", "防晒衣", "开衫",
  "运动鞋", "休闲鞋", "高跟鞋", "平底鞋", "凉鞋", "拖鞋", "皮鞋", "短靴", "长靴", "帆布鞋", "板鞋",
  "包包", "帽子", "围巾", "丝巾", "手套", "腰带", "耳饰", "发饰", "墨镜", "手表",
];
const DB_COLORS = ["黑色", "白色", "灰色", "米色", "棕色", "卡其色", "红色", "粉色", "橙色", "黄色", "绿色", "蓝色", "紫色", "藏青色", "酒红色", "军绿色", "驼色", "花色", "条纹", "格纹"];
const DB_STYLES = ["休闲", "通勤", "运动", "极简", "甜酷", "韩系", "日系", "街头", "复古", "优雅"];
const DB_MATERIALS = ["棉", "牛仔", "针织", "羽绒", "西装料", "雪纺", "丝绸", "皮革", "麻", "涤纶", "羊毛", "灯芯绒", "尼龙"];
const DB_SEASONS = ["春夏", "秋冬", "四季皆宜"];

// Map old frontend categories to new DB categories
const CATEGORY_MAP: Record<string, string> = {
  "外套": "外套", "上衣": "上衣", "裤子": "下装", "裙子": "下装",
  "鞋子": "鞋", "包包": "配饰", "帽子": "配饰", "腰带": "配饰",
  "围巾/丝巾/手套": "配饰", "耳环发饰": "配饰",
};

async function enforcePureWhiteBackground(imageDataUrl: string, apiKey: string) {
  try {
    const cleanupResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash-image",
        messages: [{
          role: "user",
          content: [
            {
              type: "text",
              text: `Clean this clothing product image and output ONLY one garment on PURE WHITE background (#FFFFFF).

STRICT RULES:
1) Keep only the garment itself.
2) Remove all non-garment artifacts, especially black bars/rectangles at top or bottom, phone status bars, app UI, labels, shadows from UI, detached fragments.
3) Background must be fully solid white (#FFFFFF), no gray tint, no transparency.
4) Keep garment colors/details unchanged and centered.`
            },
            { type: "image_url", image_url: { url: imageDataUrl } }
          ]
        }],
        modalities: ["image", "text"],
      }),
    });

    if (!cleanupResponse.ok) {
      console.error("cleanup pass failed:", cleanupResponse.status, await cleanupResponse.text());
      return imageDataUrl;
    }

    const cleanupData = await cleanupResponse.json();
    const cleaned = cleanupData.choices?.[0]?.message?.images?.[0]?.image_url?.url;
    return cleaned || imageDataUrl;
  } catch (err) {
    console.error("cleanup pass error:", err);
    return imageDataUrl;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { images } = await req.json();
    if (!images || !Array.isArray(images) || images.length === 0) {
      return new Response(JSON.stringify({ error: "请至少上传一张衣物照片" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Step 1: AI structured classification with new enums
    const classifyContent: any[] = [
      {
        type: "text",
        text: `分析这张衣物照片，按照以下枚举值精确分类。只输出标准标签，不输出多余文字。

category 枚举: ${DB_CATEGORIES.join(", ")}
sub_category 枚举: ${DB_SUB_CATEGORIES.join(", ")}
color 枚举: ${DB_COLORS.join(", ")}
style 枚举: ${DB_STYLES.join(", ")}
material 枚举: ${DB_MATERIALS.join(", ")}
season 枚举: ${DB_SEASONS.join(", ")}
thickness: 1-5 整数（1最薄，5最厚）

同时给出一个简短名称（如"黑色羽绒服"）和对应的旧分类（用于前端展示）。
旧分类枚举: ${CATEGORIES.join(", ")}`,
      },
    ];

    for (const img of images) {
      classifyContent.push({ type: "image_url", image_url: { url: img } });
    }

    const classifyResponse = await fetch(
      "https://ai.gateway.lovable.dev/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-3-flash-preview",
          messages: [{ role: "user", content: classifyContent }],
          tools: [
            {
              type: "function",
              function: {
                name: "classify_clothing",
                description: "Classify a clothing item with structured enum tags",
                parameters: {
                  type: "object",
                  properties: {
                    name: { type: "string", description: "Short name like 黑色羽绒服" },
                    category: { type: "string", enum: DB_CATEGORIES },
                    sub_category: { type: "string", enum: DB_SUB_CATEGORIES },
                    color: { type: "string", enum: DB_COLORS },
                    style: { type: "string", enum: DB_STYLES },
                    material: { type: "string", enum: DB_MATERIALS },
                    thickness: { type: "integer", minimum: 1, maximum: 5 },
                    season: { type: "string", enum: DB_SEASONS },
                    legacy_category: { type: "string", enum: CATEGORIES, description: "Old category for frontend display" },
                    legacy_tags: { type: "array", items: { type: "string" }, description: "Old sub-tags for frontend" },
                  },
                  required: ["name", "category", "sub_category", "color", "style", "material", "thickness", "season", "legacy_category", "legacy_tags"],
                  additionalProperties: false,
                },
              },
            },
          ],
          tool_choice: { type: "function", function: { name: "classify_clothing" } },
        }),
      }
    );

    let structured = {
      name: "", category: "上衣" as string, sub_category: "T恤" as string,
      color: "黑色", style: "休闲", material: "棉", thickness: 3, season: "四季皆宜",
      legacy_category: "上衣", legacy_tags: [] as string[],
    };

    if (classifyResponse.ok) {
      try {
        const classifyData = await classifyResponse.json();
        const toolCall = classifyData.choices?.[0]?.message?.tool_calls?.[0];
        if (toolCall?.function?.arguments) {
          const args = JSON.parse(toolCall.function.arguments);
          structured = {
            name: args.name || "",
            category: DB_CATEGORIES.includes(args.category) ? args.category : "上衣",
            sub_category: DB_SUB_CATEGORIES.includes(args.sub_category) ? args.sub_category : "T恤",
            color: DB_COLORS.includes(args.color) ? args.color : "黑色",
            style: DB_STYLES.includes(args.style) ? args.style : "休闲",
            material: DB_MATERIALS.includes(args.material) ? args.material : "棉",
            thickness: (args.thickness >= 1 && args.thickness <= 5) ? args.thickness : 3,
            season: DB_SEASONS.includes(args.season) ? args.season : "四季皆宜",
            legacy_category: CATEGORIES.includes(args.legacy_category) ? args.legacy_category : "上衣",
            legacy_tags: Array.isArray(args.legacy_tags) ? args.legacy_tags : [],
          };
        }
      } catch (e) {
        console.error("Classification parse error:", e);
      }
    }

    // Step 2: Background removal
    const contentParts: any[] = [
      {
        type: "text",
        text: `You are a professional product image editor specializing in clothing extraction.

TASK: Extract ONLY the clothing item from this photo and place it on a PURE WHITE background (#FFFFFF).

CRITICAL RULES:
1. REMOVE ALL non-clothing elements: backgrounds, people/body parts, phone UI, screenshot borders, black edges, watermarks, text overlays, app interface elements, status bars, navigation bars, price tags, labels.
2. If the source image is a screenshot from a shopping app or website, IGNORE all UI chrome — extract ONLY the garment itself.
3. The clothing item must have CLEAN, PRECISE edges with NO residual background pixels, NO dark halos, NO jagged borders, NO semi-transparent artifacts along the outline.
4. Pay special attention to edges: zoom in mentally on the silhouette boundary and ensure every pixel is either clothing or pure white (#FFFFFF). There should be ZERO gray/dark fringe pixels.
5. Center the clothing item, filling 75-80% of the frame.
6. Preserve the original colors, texture, and details of the garment faithfully.
7. Output a clean, professional e-commerce product photo on pure white.`,
      },
    ];
    for (const img of images) {
      contentParts.push({ type: "image_url", image_url: { url: img } });
    }

    const response = await fetch(
      "https://ai.gateway.lovable.dev/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash-image",
          messages: [{ role: "user", content: contentParts }],
          modalities: ["image", "text"],
        }),
      }
    );

    if (!response.ok) {
      const status = response.status;
      if (status === 429) return new Response(JSON.stringify({ error: "请求过于频繁，请稍后再试" }), { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      if (status === 402) return new Response(JSON.stringify({ error: "AI 额度不足，请充值后再试" }), { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      const errorText = await response.text();
      console.error("AI gateway error:", status, errorText);
      return new Response(JSON.stringify({ error: "图片处理失败，请重试" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const data = await response.json();
    const processedImageBase64 = data.choices?.[0]?.message?.images?.[0]?.image_url?.url;

    if (!processedImageBase64) {
      return new Response(JSON.stringify({ error: "未能处理图片，请换照片重试" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Step 2.5: Enforce pure white background and remove residual UI bars/artifacts
    const cleanedImageBase64 = await enforcePureWhiteBackground(processedImageBase64, LOVABLE_API_KEY);

    // Step 3: Upload to storage
    const base64Data = cleanedImageBase64.replace(/^data:image\/\w+;base64,/, "");
    const binaryData = Uint8Array.from(atob(base64Data), (c) => c.charCodeAt(0));
    const fileName = `clothing_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`;

    const { error: uploadError } = await supabase.storage
      .from("clothing-images")
      .upload(fileName, binaryData, { contentType: "image/png", upsert: false });

    let finalImageUrl = cleanedImageBase64;
    if (!uploadError) {
      const { data: publicUrlData } = supabase.storage.from("clothing-images").getPublicUrl(fileName);
      finalImageUrl = publicUrlData.publicUrl;
    } else {
      console.error("Storage upload error:", uploadError);
    }

    // Step 4: Save structured data to clothing_items table
    const { error: insertError } = await supabase.from("clothing_items").insert({
      image_url: finalImageUrl,
      category: structured.category,
      sub_category: structured.sub_category,
      color: structured.color,
      style: structured.style,
      material: structured.material,
      thickness: structured.thickness,
      season: structured.season,
      name: structured.name || null,
    });

    if (insertError) {
      console.error("DB insert error:", insertError);
    }

    return new Response(
      JSON.stringify({
        imageUrl: finalImageUrl,
        classification: {
          name: structured.name,
          category: structured.legacy_category,
          tags: structured.legacy_tags,
        },
        structured_tags: {
          category: structured.category,
          sub_category: structured.sub_category,
          color: structured.color,
          style: structured.style,
          material: structured.material,
          thickness: structured.thickness,
          season: structured.season,
        },
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("process-clothing-image error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
