import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ── 工具：手机号归一化（+86 或 11位 → +8613800138000）──
function normalizePhone(input: string): string | null {
  if (!input) return null;
  const p = input.trim();
  if (p.startsWith("+")) {
    return /^\+86\d{11}$/.test(p) ? p : null;
  }
  return /^1\d{10}$/.test(p) ? `+86${p}` : null;
}

// ── 工具：SHA-256 hex（验证码哈希存储，不存明文）──
async function sha256Hex(s: string): Promise<string> {
  const data = new TextEncoder().encode(s);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// ── 工具：RFC3986 percent-encode（阿里云 RPC 签名用）──
function percentEncode(str: string): string {
  return encodeURIComponent(str)
    .replace(/\+/g, "%20")
    .replace(/\*/g, "%2A")
    .replace(/%7E/g, "~");
}

// ── 工具：HMAC-SHA1 → base64（Deno WebCrypto）──
async function hmacSha1(key: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(key),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, enc.encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

// ── 阿里云短信 RPC 签名 ──
async function signAliyun(
  params: Record<string, string>,
  accessKeySecret: string,
): Promise<string> {
  const keys = Object.keys(params).sort();
  const canonical = keys
    .map((k) => `${percentEncode(k)}=${percentEncode(params[k])}`)
    .join("&");
  const stringToSign = `GET&${percentEncode("/")}&${percentEncode(canonical)}`;
  return await hmacSha1(`${accessKeySecret}&`, stringToSign);
}

// ── 调用阿里云 SendSms ──
async function sendAliyunSms(
  phoneE164: string,
  code: string,
): Promise<{ ok: boolean; error?: string }> {
  // 阿里云短信配置（base64 编码存 secrets，避开中文编码问题）
  const decodeB64 = (b64: string | undefined): string | undefined => {
    if (!b64) return undefined;
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  };
  const accessKeyId = decodeB64(Deno.env.get("ALIYUN_AK_ID_B64")!);
  const accessKeySecret = decodeB64(Deno.env.get("ALIYUN_AK_SECRET_B64")!);
  const signName = decodeB64(Deno.env.get("ALIYUN_SIGN_NAME_B64")!);
  const templateCode = decodeB64(Deno.env.get("ALIYUN_TEMPLATE_B64")!);
  if (!accessKeyId || !accessKeySecret || !signName || !templateCode) {
    return { ok: false, error: "阿里云短信未配置（缺少 AccessKey/签名/模板）" };
  }
  // 阿里云国内短信 PhoneNumbers 传 11 位即可
  const phoneNumber = phoneE164.replace(/^\+86/, "");

  const params: Record<string, string> = {
    AccessKeyId: accessKeyId,
    Action: "SendSms",
    Format: "JSON",
    PhoneNumbers: phoneNumber,
    RegionId: "cn-hangzhou",
    SignName: signName,
    SignatureMethod: "HMAC-SHA1",
    SignatureNonce: crypto.randomUUID(),
    SignatureVersion: "1.0",
    TemplateCode: templateCode,
    TemplateParam: JSON.stringify({ code }),
    Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    Version: "2017-05-25",
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const signature = await signAliyun(params, accessKeySecret);
    params.Signature = signature;
    const query = Object.keys(params)
      .sort()
      .map((k) => `${percentEncode(k)}=${percentEncode(params[k])}`)
      .join("&");
    const url = `https://dysmsapi.aliyuncs.com/?${query}`;
    const resp = await fetch(url, { method: "GET", signal: controller.signal });
    const data = await resp.json();
    if (!resp.ok || data.Code !== "OK") {
      console.error("Aliyun SendSms error:", data.Code, data.Message);
      const error = data.Code === "isv.AMOUNT_NOT_ENOUGH"
        ? "短信服务暂不可用，请稍后重试，或使用密码登录"
        : data.Code === "isv.BUSINESS_LIMIT_CONTROL"
          ? "验证码请求过于频繁，请稍后再试"
          : `短信发送失败（${data.Code}）`;
      return { ok: false, error };
    }
    return { ok: true };
  } catch (e) {
    console.error("Aliyun SendSms request failed:", e);
    return { ok: false, error: "短信网关请求异常，请稍后重试" };
  } finally {
    clearTimeout(timer);
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  try {
    const { phone } = await req.json();
    const normalized = normalizePhone(phone);
    if (!normalized) {
      return new Response(JSON.stringify({ ok: false, error: "手机号格式不正确" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 频率限制：第一条验证码有效期内（15 分钟）不重复下发
    // 只要该号码还存在未过期的验证码，就拦截，强制等待至过期（15 分钟后）才能重发
    const nowIso = new Date().toISOString();
    const { data: active } = await supabase
      .from("sms_verification_codes")
      .select("id")
      .eq("phone", normalized)
      .gt("expires_at", nowIso)
      .limit(1);
    if (active && active.length > 0) {
      // 已有有效验证码：这不是错误，而是「你可以直接输入验证码」的软成功。
      // 前端据此显示输入框 + 中性提示，而非红字报错把用户挡在外面。
      return new Response(
        JSON.stringify({ ok: true, alreadySent: true }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // 生成 6 位验证码
    const random = crypto.getRandomValues(new Uint32Array(1))[0];
    const code = String(100000 + random % 900000);
    const codeHash = await sha256Hex(code);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    // 存库（哈希存储）
    const { data: saved, error: insertError } = await supabase.from("sms_verification_codes").insert({
      phone: normalized,
      code_hash: codeHash,
      expires_at: expiresAt,
    }).select("id").single();
    if (insertError || !saved) {
      console.error("Insert sms code error:", insertError);
      return new Response(
        JSON.stringify({ ok: false, error: "系统繁忙，请稍后重试" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // 调阿里云下发
    const sendResult = await sendAliyunSms(normalized, code);
    if (!sendResult.ok) {
      // A failed dispatch must not block retries as an already-sent code.
      const { error: cleanupError } = await supabase.from("sms_verification_codes").delete().eq("id", saved.id);
      if (cleanupError) console.error("Failed SMS reservation cleanup:", cleanupError.message);
      return new Response(
        JSON.stringify({ ok: false, error: sendResult.error || "短信发送失败" }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("send-sms-code error:", e);
    return new Response(
      JSON.stringify({ ok: false, error: e instanceof Error ? e.message : "未知错误" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
