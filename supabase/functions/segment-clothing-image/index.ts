import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// ============================================================
// 阿里云视觉智能开放平台 - HMAC-SHA1 签名工具
// ============================================================

function percentEncode(str: string): string {
  return encodeURIComponent(str)
    .replace(/!/g, "%21")
    .replace(/'/g, "%27")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29")
    .replace(/\*/g, "%2A")
    .replace(/\+/g, "%20")
    .replace(/%7E/g, "~");
}

async function hmacSha1Sign(key: ArrayBuffer, data: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(data)
  );
  return new Uint8Array(signature);
}

function base64Encode(buffer: Uint8Array): string {
  return btoa(String.fromCharCode(...buffer));
}

/**
 * 生成阿里云视觉智能开放平台的签名 URL
 */
async function signAliyunRequest(
  accessKeyId: string,
  accessKeySecret: string,
  action: string,
  additionalParams: Record<string, string>
): Promise<string> {
  const endpoint = "https://imageseg.cn-shanghai.aliyuncs.com/";

  // 公共参数
  const publicParams: Record<string, string> = {
    Action: action,
    Format: "JSON",
    Version: "2019-12-30",
    AccessKeyId: accessKeyId,
    SignatureMethod: "HMAC-SHA1",
    Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    SignatureVersion: "1.0",
    SignatureNonce: crypto.randomUUID(),
  };

  // 合并所有参数并按 key 排序
  const allParams = { ...publicParams, ...additionalParams };
  const sortedKeys = Object.keys(allParams).sort();

  // 构建规范化查询字符串
  const canonicalizedQuery = sortedKeys
    .map((key) => `${percentEncode(key)}=${percentEncode(allParams[key])}`)
    .join("&");

  // 构建待签名字符串
  const stringToSign = `GET&${percentEncode("/")}&${percentEncode(canonicalizedQuery)}`;

  // HMAC-SHA1 签名
  const keyBytes = new TextEncoder().encode(accessKeySecret + "&");
  const signatureBytes = await hmacSha1Sign(keyBytes, stringToSign);
  const signature = base64Encode(signatureBytes);

  // URL 编码签名并追加到查询字符串
  const encodedSignature = percentEncode(signature);

  return `${endpoint}?${canonicalizedQuery}&Signature=${encodedSignature}`;
}

// ============================================================
// Edge Function 主体
// ============================================================

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { imageBase64 } = await req.json();
    if (!imageBase64) {
      return new Response(
        JSON.stringify({ error: "请提供衣物图片" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 阿里云 AK/SK（base64 编码存 secrets，避开中文编码问题）
    const decodeB64 = (b64: string | undefined): string | undefined => {
      if (!b64) return undefined;
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    };
    const ALIYUN_ACCESS_KEY_ID = decodeB64(Deno.env.get("ALIYUN_AK_ID_B64")!)!;
    const ALIYUN_ACCESS_KEY_SECRET = decodeB64(Deno.env.get("ALIYUN_AK_SECRET_B64")!)!;
    if (!ALIYUN_ACCESS_KEY_ID || !ALIYUN_ACCESS_KEY_SECRET) {
      throw new Error("阿里云 AccessKey 未配置");
    }

    // 初始化 Supabase 客户端
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Step 1: 将 base64 图片上传到 Supabase Storage（获取公开 URL）
    const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, "");
    const binaryData = Uint8Array.from(atob(base64Data), (c) => c.charCodeAt(0));
    const tempFileName = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;

    const { error: uploadError } = await supabase.storage
      .from("clothing-images")
      .upload(tempFileName, binaryData, { contentType: "image/jpeg", upsert: true });

    if (uploadError) {
      console.error("Temp upload error:", uploadError);
      throw new Error("图片上传失败");
    }

    const { data: publicUrlData } = supabase.storage
      .from("clothing-images")
      .getPublicUrl(tempFileName);

    const imageUrl = publicUrlData.publicUrl;
    console.log("Image uploaded to:", imageUrl);

    // Step 2: 调用阿里云视觉智能开放平台 - 通用分割
    const apiUrl = await signAliyunRequest(
      ALIYUN_ACCESS_KEY_ID,
      ALIYUN_ACCESS_KEY_SECRET,
      "SegmentCommonImage",
      {
        ImageURL: imageUrl,
        ReturnForm: "whiteBK", // 直接返回白底图！
      }
    );

    console.log("Image URL sent to Aliyun:", imageUrl.substring(0, 100));
    console.log("Aliyun API URL (first 300 chars):", apiUrl.substring(0, 300));

    const visionResponse = await fetch(apiUrl, { method: "GET" });
    const visionText = await visionResponse.text();

    if (!visionResponse.ok) {
      console.error("Aliyun API error:", visionResponse.status);
      console.error("Aliyun API response body:", visionText.substring(0, 1000));
      throw new Error(`阿里云视觉智能API返回错误 (${visionResponse.status}): ${visionText.substring(0, 200)}`);
    }

    let visionData: any;
    try {
      visionData = JSON.parse(visionText);
    } catch {
      console.error("Failed to parse Aliyun response:", visionText.substring(0, 500));
      throw new Error("阿里云API返回格式异常");
    }
    console.log("Aliyun API response:", JSON.stringify(visionData).slice(0, 500));

    if (!visionData || !visionData.Data || !visionData.Data.ImageURL) {
      console.error("Unexpected API response:", JSON.stringify(visionData));
      throw new Error("图片分割失败：API 未返回有效结果");
    }

    const segmentedImageUrl = visionData.Data.ImageURL;
    console.log("Segmented image URL:", segmentedImageUrl);

    // Step 3: 下载分割后的图片
    const segmentedResponse = await fetch(segmentedImageUrl);
    if (!segmentedResponse.ok) {
      throw new Error("下载分割结果失败");
    }
    const segmentedBytes = new Uint8Array(await segmentedResponse.arrayBuffer());

    // Step 4: 上传最终结果到 Supabase Storage
    const finalFileName = `clothing_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`;
    const { error: finalUploadError } = await supabase.storage
      .from("clothing-images")
      .upload(finalFileName, segmentedBytes, { contentType: "image/png", upsert: false });

    if (finalUploadError) {
      console.error("Final upload error:", finalUploadError);
      // 兜底：直接返回阿里云生成的临时 URL
      return new Response(
        JSON.stringify({
          imageUrl: segmentedImageUrl,
          warning: "上传到存储失败，使用临时 URL",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Step 5: 清理临时文件
    await supabase.storage.from("clothing-images").remove([tempFileName]).catch(() => {});

    const { data: finalUrlData } = supabase.storage
      .from("clothing-images")
      .getPublicUrl(finalFileName);

    return new Response(
      JSON.stringify({
        imageUrl: finalUrlData.publicUrl,
        success: true,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (e) {
    console.error("segment-clothing-image error:", e);
    return new Response(
      JSON.stringify({
        error: e instanceof Error ? e.message : "处理失败，请重试",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
