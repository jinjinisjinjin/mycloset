import { createClient } from "https://esm.sh/@supabase/supabase-js@2.110.0";
import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

async function sha256Hex(value: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), b=>b.toString(16).padStart(2,"0")).join("");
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
): Promise<{ ok: boolean; error?: string; failureCode?: 'billing'|'configuration'|'provider'|'delivery_unknown' }> {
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
    return { ok: false, error: "阿里云短信未配置（缺少 AccessKey/签名/模板）",failureCode:'configuration' };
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
  const timer = setTimeout(() => controller.abort(), 4000);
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
      console.warn("sms_provider_rejected", String(data.Code).replace(/[^A-Za-z0-9_.]/g, ""));
      const error = data.Code === "isv.AMOUNT_NOT_ENOUGH"
        ? "短信服务暂不可用，请稍后重试，或使用密码登录"
        : data.Code === "isv.BUSINESS_LIMIT_CONTROL"
          ? "验证码请求过于频繁，请稍后再试"
          : "短信服务暂不可用，请稍后重试，或使用密码登录";
      return { ok: false, error, failureCode:data.Code==='isv.AMOUNT_NOT_ENOUGH'?'billing':'provider' };
    }
    return { ok: true };
  } catch (e) {
    console.warn("sms_provider_unavailable");
    return { ok: false, error: "短信网关请求异常，请稍后重试", failureCode:'delivery_unknown' };
  } finally {
    clearTimeout(timer);
  }
}


// Only GoTrue's signed hook may reach the paid provider; direct public OTP requests
// share this same atomic phone/global budget and cannot bypass it.
Deno.serve(async (req: Request) => {
  const json = (body: unknown, status=200) => new Response(JSON.stringify(body), {status,headers:{"Content-Type":"application/json"}});
  if(req.method!=="POST") return json({error:{http_code:405,message:"Method not allowed"}},405);
  let event: {user:{phone:string};sms:{otp:string;phone?:string}};
  try {
    const secret=Deno.env.get("SEND_SMS_HOOK_SECRET")?.replace(/^v1,whsec_/, "");
    if(!secret) throw new Error("missing hook secret");
    event=new Webhook(secret).verify(await req.text(),Object.fromEntries(req.headers)) as typeof event;
  } catch { return json({error:{http_code:401,message:"Unauthorized"}},401); }
  const phone="+"+String(event.sms?.phone||event.user?.phone||"").replace(/^\+/,"");
  if(!/^\+861[3-9]\d{9}$/.test(phone)||!/^\d{6}$/.test(event.sms?.otp||"")) return json({error:{http_code:400,message:"手机号格式不正确"}},400);
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:reserved,error}=await db.rpc("reserve_sms_dispatch",{target_phone:phone,target_hash:await sha256Hex(event.sms.otp)});
  if(error||!reserved?.ok) return json({error:{http_code:429,message:reserved?.error||"短信服务暂不可用，请稍后重试"}},429);
  const sent=await sendAliyunSms(phone,event.sms.otp);
  const {error:saveError}=await db.from("sms_dispatches").update({status:sent.ok?"sent":"failed",...(!sent.ok?{expires_at:new Date().toISOString(),failure_code:sent.failureCode||'provider'}:{})}).eq("id",reserved.id);
  if(!sent.ok||saveError) return json({error:{http_code:503,message:sent.error||"短信服务暂不可用，请重新获取"}},503);
  return json({});
});
