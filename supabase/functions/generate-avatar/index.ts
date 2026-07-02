import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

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
    const { photoBase64, height, weight } = await req.json();
    if (!photoBase64) {
      return new Response(JSON.stringify({ error: "No photo provided" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY is not configured");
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
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `A hyper-realistic 3D digital human character, based on the reference photo of this person. The person's height is ${height || "unknown"}cm and weight is ${weight || "unknown"}kg — use these to determine accurate body proportions.

CRITICAL STYLE:
- Hyper-realistic 3D character, NOT cartoon, NOT anime, NOT 2D illustration, NOT painting.
- The skin has natural texture with visible pores, rendered in Unreal Engine 5 quality with cinematic lighting, soft front key light, and subtle rim light.
- Photorealistic, 8K, ultra-detailed.

FACE & BODY — IDENTITY PRESERVATION WITH NATURAL ENHANCEMENT:
- Based on the uploaded real photo, generate a digital human that highly preserves the person's facial features and facial proportions. The result must look like THE SAME PERSON with clear recognizability.
- While maintaining recognizability, subtly optimize facial contours and skin texture to enhance overall refinement and approachability. The result should look natural, attractive, and charming.
- AVOID over-beautification that causes loss of resemblance. The enhancement should be subtle and natural — like professional photography lighting and post-processing, NOT plastic surgery.
- Strictly replicate the person's exact face shape, hairstyle, hair color, skin tone, and body build from the photo.
- Realistic body proportions matching the given height and weight.

HEAD ACCESSORIES REMOVAL — CRITICAL:
- Keep the user's ORIGINAL hairstyle exactly as it is (length, color, parting, texture).
- COMPLETELY REMOVE all head accessories: headbands, hairbands, earrings, scarves, hair clips, hair ties (visible ones), ribbons, bows, hats, glasses, and any other decorative items on or around the head.
- The resulting digital human must have a clean, unadorned head with only the natural hairstyle remaining.
- If the reference photo shows earrings, headbands, or any head decorations, they must NOT appear in the output.

CLOTHING:
- Simple white T-shirt, blue jeans, and simple white shoes. All clothing must be fully visible.

FRAMING — CRITICAL:
- MUST show the COMPLETE full body from the TOP OF THE HEAD (including all hair) to the BOTTOM OF THE SHOES. Nothing may be cropped or cut off.
- Leave at least 10% padding above the head and below the feet.
- The character should occupy approximately 80% of the vertical canvas, centered.
- DO NOT crop at the ankles, DO NOT crop the top of the head.

BACKGROUND:
- Plain white background (#FFFFFF), no distractions, no shadows on background, no gradients, no environment.

POSE:
- Standing in a natural, relaxed pose. Arms slightly away from body. Calm, composed expression.`,
                },
                {
                  type: "image_url",
                  image_url: {
                    url: photoBase64,
                  },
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
        return new Response(
          JSON.stringify({ error: "请求过于频繁，请稍后再试" }),
          {
            status: 429,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "AI 额度不足，请充值后再试" }),
          {
            status: 402,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);
      return new Response(
        JSON.stringify({ error: "AI 生成失败，请重试" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const data = await response.json();
    const generatedImageUrl =
      data.choices?.[0]?.message?.images?.[0]?.image_url?.url;

    if (!generatedImageUrl) {
      return new Response(
        JSON.stringify({ error: "未能生成图像，请换一张照片重试" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    return new Response(
      JSON.stringify({ avatarUrl: generatedImageUrl }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (e) {
    console.error("generate-avatar error:", e);
    return new Response(
      JSON.stringify({
        error: e instanceof Error ? e.message : "Unknown error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
