import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Map Chinese category to garment type for prompt
const CATEGORY_TYPE_MAP: Record<string, string> = {
  外套: "outerwear/jacket",
  上衣: "top garment",
  裤子: "pants/trousers",
  裙子: "skirt/dress",
  鞋子: "shoes/footwear",
  包包: "bag/handbag",
  帽子: "hat/cap",
  腰带: "belt",
  "围巾/丝巾/手套": "scarf/gloves",
  耳环发饰: "earrings/hair accessories",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { imageUrl, category, name } = await req.json();
    if (!imageUrl) {
      return new Response(JSON.stringify({ error: "请提供衣物图片" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const garmentType = CATEGORY_TYPE_MAP[category] || "clothing item";
    const itemName = name || category || "clothing item";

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
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `Based on the reference image of this ${itemName} (${garmentType}), generate a photorealistic 3D render of the EXACT SAME garment.

CRITICAL REQUIREMENTS:
1. The clothing must be an EXACT replica of the reference — same color, pattern, texture, design details, buttons, zippers, stitching.
2. Render it as a hyper-realistic 3D object with natural fabric folds, wrinkles, and draping as if being worn on an invisible human body.
3. Use Unreal Engine 5 quality rendering with cinematic lighting: soft front key light, subtle rim light, and ambient occlusion.
4. The fabric material must look physically accurate — show proper cloth simulation with natural gravity and weight.
5. Background MUST be pure white (#FFFFFF). No shadows on the background, no gradients, no environment.
6. The garment should be centered and occupy about 75-80% of the frame.
7. This is a ${garmentType} — render it in its natural worn position/shape.
8. Photorealistic, 8K quality, ultra-detailed textures.

OUTPUT: A single clean product shot of the 3D-rendered garment on a pure white background.`,
                },
                {
                  type: "image_url",
                  image_url: { url: imageUrl },
                },
              ],
            },
          ],
          modalities: ["image", "text"],
        }),
      }
    );

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "请求过于频繁，请稍后再试" }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI 额度不足，请充值后再试" }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);
      return new Response(JSON.stringify({ error: "3D渲染失败，请重试" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    const rendered3dBase64 = data.choices?.[0]?.message?.images?.[0]?.image_url?.url;

    if (!rendered3dBase64) {
      return new Response(JSON.stringify({ error: "未能生成3D渲染，请重试" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Upload to storage
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const base64Data = rendered3dBase64.replace(/^data:image\/\w+;base64,/, "");
    const binaryData = Uint8Array.from(atob(base64Data), (c) => c.charCodeAt(0));
    const fileName = `3d_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`;

    const { error: uploadError } = await supabase.storage
      .from("clothing-images")
      .upload(fileName, binaryData, { contentType: "image/png", upsert: false });

    if (uploadError) {
      console.error("Storage upload error:", uploadError);
      return new Response(JSON.stringify({ rendered3dUrl: rendered3dBase64 }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: publicUrlData } = supabase.storage.from("clothing-images").getPublicUrl(fileName);

    return new Response(JSON.stringify({ rendered3dUrl: publicUrlData.publicUrl }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("render-3d-clothing error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
