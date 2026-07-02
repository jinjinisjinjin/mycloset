import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { temp, weather_desc, season_hint, worn_item_ids } = await req.json();

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Fetch all clothing items from DB
    const { data: allItems, error: fetchError } = await supabase
      .from("clothing_items")
      .select("*");

    if (fetchError || !allItems || allItems.length === 0) {
      return new Response(
        JSON.stringify({ error: "衣橱里还没有衣服，请先添加衣物", items: [] }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Determine season filter from temperature
    let seasonFilter: string[];
    if (temp <= 12) {
      seasonFilter = ["秋冬", "四季皆宜"];
    } else if (temp >= 25) {
      seasonFilter = ["春夏", "四季皆宜"];
    } else {
      seasonFilter = ["春夏", "秋冬", "四季皆宜"];
    }

    // Pre-filter by season and thickness
    const seasonItems = allItems.filter((item: any) =>
      seasonFilter.includes(item.season)
    );

    // Further filter by thickness based on temp
    const candidates = seasonItems.filter((item: any) => {
      if (temp <= 5) return item.thickness >= 3;
      if (temp <= 15) return item.thickness >= 2;
      if (temp >= 28) return item.thickness <= 2;
      return true;
    });

    let itemsToUse = candidates.length >= 3 ? candidates : seasonItems.length >= 3 ? seasonItems : allItems;

    // Build worn items description for AI prompt
    let wornItemsDesc = "";
    let wornCategories: string[] = [];
    // === END DEBUG ===
    if (worn_item_ids && worn_item_ids.length > 0) {
      const wornItems = allItems.filter((item: any) => worn_item_ids.includes(item.id));
      if (wornItems.length > 0) {
        wornCategories = [...new Set(wornItems.map((item: any) => item.category))];
        wornItemsDesc = `【已穿衣物 - 不可再推荐同类别】\n${wornItems.map((item: any) => `${item.category}/${item.sub_category} | ${item.color} | ${item.style}`).join("\n")}\n已穿类别：${wornCategories.join("、")}\n\n请根据已穿衣物的风格、色系，只推荐【未穿类别】的搭配单品。`;
        // Exclude already worn items AND same-category items from candidates
        itemsToUse = itemsToUse.filter((item: any) => !worn_item_ids.includes(item.id) && !wornCategories.includes(item.category));
      }
    }

    // Determine which categories are still needed
    const allCategories = ["上衣", "下装", "外套", "鞋", "配饰"];
    const missingCategories = allCategories.filter(c => !wornCategories.includes(c));



    // Build item descriptions for AI
    const itemDescriptions = itemsToUse.map((item: any) =>
      `ID:${item.id} | ${item.category}/${item.sub_category} | ${item.color} | ${item.style} | ${item.material} | 厚度${item.thickness} | ${item.season} | ${item.name || "无名"}`
    ).join("\n");

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const response = await fetch(
      "https://ai.gateway.lovable.dev/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: [
            {
              role: "user",
              content: `你是一位专业时尚搭配师。当前气温 ${temp}°C，天气 ${weather_desc || "未知"}。

${wornItemsDesc}

${worn_item_ids?.length ? `【重要约束 - 必须遵守】\n- 已穿类别（${wornCategories.join("、")}）的衣物绝对不能再推荐！\n- 只从以下未穿类别中推荐：${missingCategories.join("、")}\n- 推荐的每件衣物必须来自未穿类别` : "请从以下衣橱中挑选一套穿搭。如果衣橱中有合适的上衣、下装、鞋子，则推荐完整一套（上衣1件 + 下装1件 + 鞋1双，外套可选）。如果衣橱中某类衣物缺失或不合适，则不必强行凑齐，按实际可搭配情况推荐即可。"}

【配饰规则】
如果衣橱中有包包、帽子、围巾、丝巾、手套、耳饰、发饰、墨镜、手表等配饰，且与整套穿搭的风格、配色、天气协调，可选配0-3件配饰。配饰必须：
- 风格与主穿搭统一（如休闲配休闲包，通勤配皮质公文包）
- 颜色与整体色系协调，不增加额外色系
- 适合当前天气（如冬天可配围巾手套，夏天不配厚围巾）
- 不勉强搭配，没有合适配饰则不推荐

【审美规则 - 必须严格遵守】
1. 全身色系不超过3种，配色高级柔和，优先同色系、邻近色、或黑白灰搭配，高级撞色最后考虑
2. 风格统一，不混搭冲突风格（如运动+优雅）
3. 版型协调，上短下长、松紧平衡，显高显瘦
4. 材质质感协调，整体日常、高级、好看
5. 根据气温选择合适厚度

【衣橱清单】
${itemDescriptions}

请只输出选中衣物的ID列表（包括配饰），不要输出其他内容。`,
            },
          ],
          tools: [
            {
              type: "function",
              function: {
                name: "select_outfit",
                description: "Select clothing item IDs for the recommended outfit",
                parameters: {
                  type: "object",
                  properties: {
                    selected_ids: {
                      type: "array",
                      items: { type: "string" },
                      description: "Array of clothing_items IDs selected for this outfit",
                    },
                    reason: {
                      type: "string",
                      description: "Brief reason for this combination in Chinese",
                    },
                  },
                  required: ["selected_ids", "reason"],
                  additionalProperties: false,
                },
              },
            },
          ],
          tool_choice: { type: "function", function: { name: "select_outfit" } },
        }),
      }
    );

    if (!response.ok) {
      console.error("AI recommend error:", response.status, await response.text());
      // Fallback: simple rule-based pick
      return new Response(
        JSON.stringify({ items: fallbackRecommend(itemsToUse, temp), reason: "基于气温的基础推荐" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const data = await response.json();
    const toolCall = data.choices?.[0]?.message?.tool_calls?.[0];
    
    if (toolCall?.function?.arguments) {
      const args = JSON.parse(toolCall.function.arguments);
      const selectedIds: string[] = args.selected_ids || [];
      const reason: string = args.reason || "";

      const selectedItems = allItems.filter((item: any) => selectedIds.includes(item.id));

      // If AI returned too few items, supplement with fallback
      if (selectedItems.length < 2) {
        return new Response(
          JSON.stringify({ items: fallbackRecommend(itemsToUse, temp), reason: "基于气温的基础推荐" }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({ items: selectedItems, reason }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ items: fallbackRecommend(itemsToUse, temp), reason: "基于气温的基础推荐" }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("recommend-outfit error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error", items: [] }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

// Simple fallback: pick one from each category
function fallbackRecommend(items: any[], temp: number): any[] {
  const tops = items.filter((i: any) => i.category === "上衣");
  const bottoms = items.filter((i: any) => i.category === "下装");
  const shoes = items.filter((i: any) => i.category === "鞋");
  const outerwear = items.filter((i: any) => i.category === "外套");

  const result: any[] = [];
  if (tops.length > 0) result.push(tops[Math.floor(Math.random() * tops.length)]);
  if (bottoms.length > 0) result.push(bottoms[Math.floor(Math.random() * bottoms.length)]);
  if (shoes.length > 0) result.push(shoes[Math.floor(Math.random() * shoes.length)]);
  if (temp <= 15 && outerwear.length > 0) result.push(outerwear[Math.floor(Math.random() * outerwear.length)]);

  return result;
}
