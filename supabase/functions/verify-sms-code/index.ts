import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function normalizePhone(input: string): string | null {
  if (!input) return null;
  const p = input.trim();
  if (p.startsWith("+")) {
    return /^\+86\d{11}$/.test(p) ? p : null;
  }
  return /^1\d{10}$/.test(p) ? `+86${p}` : null;
}

async function sha256Hex(s: string): Promise<string> {
  const data = new TextEncoder().encode(s);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  try {
    const { phone, code } = await req.json();
    const normalized = normalizePhone(phone);
    if (!normalized) {
      return new Response(JSON.stringify({ ok: false, error: "手机号格式不正确" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!code || !/^\d{4,8}$/.test(String(code))) {
      return new Response(JSON.stringify({ ok: false, error: "请输入验证码" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 取该号码最新一条验证码
    const { data: rows, error: qErr } = await supabase
      .from("sms_verification_codes")
      .select("*")
      .eq("phone", normalized)
      .order("created_at", { ascending: false })
      .limit(1);
    if (qErr) {
      console.error("Query sms code error:", qErr);
      return new Response(JSON.stringify({ ok: false, error: "系统繁忙，请稍后重试" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const row = rows?.[0];
    if (!row) {
      return new Response(JSON.stringify({ ok: false, error: "请先获取验证码" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      return new Response(JSON.stringify({ ok: false, error: "验证码已过期，请重新获取" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (row.attempts >= 5) {
      return new Response(JSON.stringify({ ok: false, error: "尝试次数过多，请重新获取" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const hash = await sha256Hex(String(code));
    if (hash !== row.code_hash) {
      await supabase
        .from("sms_verification_codes")
        .update({ attempts: row.attempts + 1 })
        .eq("id", row.id);
      return new Response(JSON.stringify({ ok: false, error: "验证码错误" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 校验通过：标记已用
    await supabase
      .from("sms_verification_codes")
      .update({ attempts: 999 })
      .eq("id", row.id);

    // 查找或创建该手机号用户
    let userId: string | null = null;
    const { data: existing } = await supabase
      .schema("auth")
      .from("users")
      .select("id")
      .eq("phone", normalized)
      .maybeSingle();
    if (existing?.id) {
      userId = existing.id;
    } else {
      const { data: created, error: createErr } = await supabase.auth.admin.createUser({
        phone: normalized,
        phone_confirm: true,
      });
      if (createErr || !created?.user) {
        console.error("Create user error:", createErr);
        return new Response(JSON.stringify({ ok: false, error: "账号创建失败，请重试" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      userId = created.user.id;
    }

    // 签发登录态
    const { data: sess, error: sessErr } = await supabase.auth.admin.generateSession({
      userId,
    });
    if (sessErr || !sess?.session) {
      console.error("Generate session error:", sessErr);
      return new Response(JSON.stringify({ ok: false, error: "登录态签发失败，请重试" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(
      JSON.stringify({
        access_token: sess.session.access_token,
        refresh_token: sess.session.refresh_token,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    console.error("verify-sms-code error:", e);
    return new Response(
      JSON.stringify({ ok: false, error: e instanceof Error ? e.message : "未知错误" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
