import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const BODY_PART_MAP: Record<string, string> = {
  外套: "outerwear",
  上衣: "top",
  裤子: "bottom",
  裙子: "bottom",
  下装: "bottom",
  鞋子: "shoes",
  鞋: "shoes",
  包包: "accessory",
  帽子: "accessory",
  腰带: "accessory",
  配饰: "accessory",
  "围巾/丝巾/手套": "accessory",
  耳环发饰: "accessory",
};

const SUB_CATEGORY_LABEL: Record<string, string> = {
  top: "款式",
  outerwear: "款式",
  bottom: "版型",
  shoes: "类型",
  accessory: "类型",
};

const formatItemLabel = (item: any) => {
  const label = item.name || item.category;
  let result = label;
  // Append sub_category for silhouette/fit clarity
  if (item.subCategory) {
    const bodyPart = BODY_PART_MAP[item.category] || "accessory";
    const tag = SUB_CATEGORY_LABEL[bodyPart] || "类型";
    result += ` (${tag}: ${item.subCategory})`;
  }
  if (item.colorHint) {
    result += ` [REQUIRED COLOR: ${item.colorHint}]`;
  }
  return result;
};

// ── Build prompt content for a single dressing step ──
function buildPromptContent(
  avatarUrl: string,
  identityUrl: string | undefined,
  items: any[],
  stepLabel: string,
): any[] {
  const tops = items.filter((i: any) => BODY_PART_MAP[i.category] === "top");
  const outerwear = items.filter((i: any) => BODY_PART_MAP[i.category] === "outerwear");
  const bottoms = items.filter((i: any) => BODY_PART_MAP[i.category] === "bottom");
  const shoes = items.filter((i: any) => BODY_PART_MAP[i.category] === "shoes");
  const accessories = items.filter((i: any) => BODY_PART_MAP[i.category] === "accessory");

  const changedParts: string[] = [];
  const unchangedParts: string[] = [];

  // When both top and outerwear exist, add explicit layering + color isolation instructions
  const hasLayering = tops.length > 0 && outerwear.length > 0;

  if (tops.length > 0) {
    const topLabel = tops.map(formatItemLabel).join(", ");
    if (hasLayering) {
      changedParts.push(`INNER TOP (underneath outerwear, visible at collar/hood/hem) → CHANGE TO: ${topLabel} (use the reference images provided)\n     ⚠️ COLOR ISOLATION: The inner garment's color belongs ONLY to this garment. Do NOT let the outerwear color bleed onto the inner top. Hood, hood trim, cuffs, and hem of the inner top must match the INNER TOP's own color, NOT the outerwear color.`);
    } else {
      changedParts.push(`UPPER BODY (TOP) → CHANGE TO: ${topLabel} (use the reference images provided)`);
    }
  } else {
    unchangedParts.push("UPPER BODY (INNER/TOP): DO NOT CHANGE. Keep EXACTLY as shown in the current avatar base image.");
  }
  if (outerwear.length > 0) {
    const outerLabel = outerwear.map(formatItemLabel).join(", ");
    if (hasLayering) {
      changedParts.push(`OUTERWEAR (worn ON TOP, covers inner top's torso but NOT its hood/collar) → CHANGE TO: ${outerLabel} (use the reference images provided)\n     ⚠️ COLOR ISOLATION: The outerwear color belongs ONLY to the outerwear. Do NOT bleed outerwear color onto the inner garment's hood, hood trim, collar, or cuffs.`);
    } else {
      changedParts.push(`OUTERWEAR (JACKET/COAT, worn OVER the top) → CHANGE TO: ${outerLabel} (use the reference images provided)`);
    }
  } else {
    unchangedParts.push("OUTERWEAR: DO NOT CHANGE. Keep EXACTLY as shown in the current avatar base image (or none if not wearing one).");
  }
  if (bottoms.length > 0) {
    changedParts.push(`LOWER BODY → CHANGE TO: ${bottoms.map(formatItemLabel).join(", ")} (use the reference images provided)`);
  } else {
    unchangedParts.push("LOWER BODY: DO NOT CHANGE. Keep EXACTLY as shown in the current avatar base image.");
  }
  if (shoes.length > 0) {
    changedParts.push(`FEET → CHANGE TO: ${shoes.map(formatItemLabel).join(", ")} (use the reference images provided)`);
  } else {
    unchangedParts.push("FEET/SHOES: DO NOT CHANGE. Keep EXACTLY as shown in the current avatar base image.");
  }
  if (accessories.length > 0) {
    changedParts.push(`ACCESSORIES → ADD: ${accessories.map(formatItemLabel).join(", ")} (use the reference images provided)`);
  }

  const hasIdentityAnchor = Boolean(identityUrl && identityUrl !== avatarUrl);

  const content: any[] = [
    {
      type: "text",
      text: `[${stepLabel}] You are performing a PARTIAL CLOTHING EDIT on an existing digital human.

TASK TYPE (NON-NEGOTIABLE):
- This is IMAGE EDITING / GARMENT SWAP, NOT character re-generation.
- Keep the exact same person from the provided identity anchor. Only update specified garments.

INPUT IMAGE ROLES:
- IMAGE #1 (CURRENT AVATAR BASE): This is the exact outfit/composition baseline. Keep all unchanged regions identical to this image.
- IMAGE #2 (IDENTITY ANCHOR): If provided, this is the face/hair/body identity ground truth and MUST dominate identity decisions.
- OTHER IMAGES: Clothing references only. Never borrow their face/body.

IDENTITY LOCK — HIGHEST PRIORITY:
- Preserve same face geometry, skin tone, facial features, hairstyle, hair accessories, and body proportions.
- No beautification, no age shift, no ethnicity shift, no facial replacement.

═══════════════════════════════════
CLOTHING FIDELITY — CRITICAL:
═══════════════════════════════════
Each clothing reference image is the GROUND TRUTH for that garment. You MUST reproduce the garment with EXACT fidelity:
1. PATTERN: Copy the exact pattern from the reference. Do NOT simplify or substitute.
2. COLOR: Match every color precisely. "Light blue" ≠ "dark blue". "Baby blue" ≠ "navy". Reproduce the EXACT shade.
3. TEXTURE & MATERIAL: Reproduce the fabric appearance.
4. SILHOUETTE & LENGTH: Match the exact shape and length.
5. DETAILS: Buttons, zippers, pockets, seams — reproduce all visible details.
6. Think of it as a COPY-PASTE of the garment onto the person's body.

═══════════════════════════════════
LAYERING & COLOR ISOLATION — CRITICAL:
═══════════════════════════════════
When multiple garments overlap (e.g., hoodie under jacket):
- Each garment has its OWN color. Colors must NOT bleed between layers.
- The hood/hood trim of a hoodie belongs to the HOODIE, not the jacket. Render it in the hoodie's color.
- Visible parts of the inner garment (hood, collar, cuffs, hem peeking out) must retain the inner garment's color.
- The outerwear color applies ONLY to the outerwear itself.

STRICT PRIORITY ORDER:
1) Preserve identity from identity anchor (or image #1 when no anchor exists).
2) Preserve unchanged clothing/regions from current avatar base (image #1).
3) Apply selected clothing references with EXACT FIDELITY to specified parts only.

ABSOLUTE REGION CONTROL:
- You may ONLY modify clothing regions listed in "PARTS TO CHANGE".
- Any region not listed must remain visually identical to image #1.
- EVERY garment listed MUST appear in the final output.

ANTI-SCREENSHOT / NO-FRAME RULE:
- NEVER output phone UI, status bar, gallery controls, black bars, borders, watermarks, or text overlays.
- Output must be a clean full-body render on pure white background only.

═══════════════════════════════════
PARTS TO CHANGE:
${changedParts.length > 0 ? changedParts.map(p => `• ${p}`).join("\n") : "• NONE"}

PARTS TO KEEP UNCHANGED:
${unchangedParts.length > 0 ? unchangedParts.map(p => `• ${p}`).join("\n") : "• NONE"}
═══════════════════════════════════

SELF-CHECK BEFORE FINAL OUTPUT:
- [ ] Same person identity as anchor/base
- [ ] Only requested clothing parts changed
- [ ] Every requested garment is visibly worn in its target region
- [ ] Each changed garment matches its reference image color EXACTLY (light blue stays light blue, NOT dark blue)
- [ ] Inner garment color is its OWN color, NOT contaminated by outerwear color
- [ ] Hood/hood trim color matches the HOODIE color, NOT the outerwear color
- [ ] Outerwear color does NOT bleed onto inner layers (collar, hood, cuffs)
- [ ] Full body visible including feet and shoes
- [ ] No screenshot UI/borders/black bars
- [ ] Plain white background
If any fails, regenerate internally until all pass.

OUTPUT: one clean full-body image, only requested clothing changed, identity preserved, clothing faithfully reproduced from references.`,
    },
    { type: "image_url", image_url: { url: avatarUrl } },
  ];

  if (hasIdentityAnchor) {
    content.push({
      type: "text",
      text: "Identity Anchor Image: authoritative for face, hair, body, and person identity.",
    });
    content.push({ type: "image_url", image_url: { url: identityUrl! } });
  }

  for (const [index, item] of items.entries()) {
    const primaryRef = item.imageUrl || item.fallbackImageUrl;
    if (!primaryRef) continue;
    content.push({
      type: "text",
      text: `CLOTHING REFERENCE ${index + 1}: "${formatItemLabel(item)}" (category: ${item.category}). EXACTLY REPRODUCE this garment.`,
    });
    content.push({ type: "image_url", image_url: { url: primaryRef } });
    if (item.fallbackImageUrl && item.fallbackImageUrl !== primaryRef) {
      content.push({ type: "text", text: `Supplementary reference for same item (shape/details).` });
      content.push({ type: "image_url", image_url: { url: item.fallbackImageUrl } });
    }
  }

  return content;
}

// ── Call the AI model once and return base64 image ──
async function callDressingModel(content: any[], apiKey: string): Promise<{ base64?: string; error?: string; status?: number }> {
  const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "google/gemini-3-pro-image-preview",
      messages: [{ role: "user", content }],
      modalities: ["image", "text"],
    }),
  });

  if (!response.ok) {
    if (response.status === 429) return { error: "请求过于频繁，请稍后再试", status: 429 };
    if (response.status === 402) return { error: "AI 额度不足，请充值后再试", status: 402 };
    const errorText = await response.text();
    console.error("AI gateway error:", response.status, errorText);
    return { error: "换装失败，请重试", status: 500 };
  }

  const data = await response.json();
  const base64 = data.choices?.[0]?.message?.images?.[0]?.image_url?.url;
  if (!base64) return { error: "换装未成功，请重试", status: 500 };
  return { base64 };
}

// ── Upload base64 image to storage ──
async function uploadImage(base64Url: string): Promise<string> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  const base64Data = base64Url.replace(/^data:image\/\w+;base64,/, "");
  const binaryData = Uint8Array.from(atob(base64Data), (c) => c.charCodeAt(0));
  const fileName = `dressed_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`;

  const { error } = await supabase.storage
    .from("clothing-images")
    .upload(fileName, binaryData, { contentType: "image/png", upsert: false });

  if (error) {
    console.error("Storage upload error:", error);
    return base64Url; // fallback to base64
  }

  const { data: publicUrlData } = supabase.storage.from("clothing-images").getPublicUrl(fileName);
  return publicUrlData.publicUrl;
}

// ── Extract prompt text and image info from content array ──
function extractDebugFromContent(content: any[]): { promptText: string; imageRefs: string[] } {
  let promptText = "";
  const imageRefs: string[] = [];
  for (const part of content) {
    if (part.type === "text") {
      promptText += part.text + "\n";
    } else if (part.type === "image_url") {
      const url = part.image_url?.url || "";
      // Truncate base64 for readability
      if (url.startsWith("data:")) {
        imageRefs.push(url.substring(0, 60) + "...[base64]");
      } else {
        imageRefs.push(url);
      }
    }
  }
  return { promptText, imageRefs };
}

// ── Main handler ──
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { avatarUrl, identityUrl, clothingItems = [] } = await req.json();
    if (!avatarUrl) {
      return new Response(JSON.stringify({ error: "请先生成数字人形象" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const normalizedItems = Array.isArray(clothingItems)
      ? clothingItems.filter((item: any) => item?.category && (item?.imageUrl || item?.fallbackImageUrl))
      : [];

    // Split items by body part
    const topItems = normalizedItems.filter((i: any) => {
      const bp = BODY_PART_MAP[i.category];
      return bp === "top" || bp === "outerwear";
    });
    const bottomItems = normalizedItems.filter((i: any) => BODY_PART_MAP[i.category] === "bottom");
    const shoeItems = normalizedItems.filter((i: any) => BODY_PART_MAP[i.category] === "shoes");
    const accessoryItems = normalizedItems.filter((i: any) => BODY_PART_MAP[i.category] === "accessory");

    // Log category mapping for debugging
    console.log("Item category mapping:", normalizedItems.map((i: any) => `${i.name||i.category} → category="${i.category}" → bodyPart="${BODY_PART_MAP[i.category] || 'UNMAPPED'}"`));

    // Build steps: each body region is a separate step
    const steps: { label: string; items: any[] }[] = [];
    if (topItems.length > 0) {
      steps.push({ label: "上衣+外套", items: [...topItems, ...accessoryItems] });
    } else if (accessoryItems.length > 0) {
      steps.push({ label: "配饰", items: accessoryItems });
    }
    if (bottomItems.length > 0) {
      steps.push({ label: "下装", items: bottomItems });
    }
    if (shoeItems.length > 0) {
      steps.push({ label: "鞋子", items: shoeItems });
    }

    let currentAvatarUrl = avatarUrl;
    const debugSteps: any[] = [];
    const totalSteps = steps.length;

    for (let idx = 0; idx < steps.length; idx++) {
      const step = steps[idx];
      const stepNum = idx + 1;
      console.log(`Step ${stepNum}/${totalSteps}: dressing ${step.label} (${step.items.length} items)`);

      const content = buildPromptContent(
        currentAvatarUrl,
        identityUrl,
        step.items,
        `STEP ${stepNum}/${totalSteps}: ${step.label}`
      );
      const { promptText, imageRefs } = extractDebugFromContent(content);
      const result = await callDressingModel(content, LOVABLE_API_KEY);

      const stepDebug: any = {
        step: stepNum,
        label: step.label,
        itemsSent: step.items.map((i: any) => `${i.name || i.category} (${i.category}, bodyPart=${BODY_PART_MAP[i.category] || 'unknown'})`),
        promptText,
        imageRefCount: imageRefs.length,
        imageRefs,
        resultUrl: null,
        error: null,
      };

      if (result.error) {
        stepDebug.error = result.error;
        debugSteps.push(stepDebug);
        // If a later step fails, return the best result so far
        if (currentAvatarUrl !== avatarUrl) {
          console.warn(`Step ${stepNum} failed, returning previous result`);
          return new Response(JSON.stringify({ dressedUrl: currentAvatarUrl, debug: debugSteps }), {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ error: result.error, debug: debugSteps }), {
          status: result.status || 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const uploadedUrl = await uploadImage(result.base64!);
      currentAvatarUrl = uploadedUrl;
      stepDebug.resultUrl = uploadedUrl;
      debugSteps.push(stepDebug);
      console.log(`Step ${stepNum} complete`);
    }

    return new Response(JSON.stringify({ dressedUrl: currentAvatarUrl, debug: debugSteps }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("dress-digital-human error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
