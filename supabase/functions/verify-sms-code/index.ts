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

// 生成一个随机临时密码，仅用于 Edge Function 内部签发 session
function generateTempPassword(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*";
  const arr = new Uint8Array(32);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join("");
}

// 提取 11 位国内手机号，用于容错比对（兼容 +86xxx / 86xxx / xxx 多种存储格式）
function bare11(p: string): string | null {
  const d = (p || "").replace(/\D/g, "");
  const m = d.match(/(\d{11})$/);
  return m ? m[1] : null;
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

    // 查找或创建该手机号用户，并设置一个临时密码用于内部签发 session
    const tempPassword = generateTempPassword();
    const target = bare11(normalized); // 11 位国内号，用于容错比对

    // 通过 admin API 查找已注册用户（按 11 位国内号容错比对，兼容不同存储格式）
    async function findUserByPhone(bare: string) {
      let page = 1;
      for (;;) {
        const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
        if (error || !data) return null;
        const found = data.users.find((u) => {
          const b = bare11(u.phone || "");
          return b ? b === bare : false;
        });
        if (found) return found;
        if (data.users.length < 200) return null;
        page++;
      }
    }

    let userId: string | null = null;
    const existing = target ? await findUserByPhone(target) : null;
    // 用于前端判断：新注册用户需在登录后强制设置密码；已注册用户直接进主页
    let isNewUser = !existing;
    // 是否需要跳「设置密码」页：新创建的用户、或已注册但从未真正设过密码的用户都应为 true
    // 以 app_metadata.password_set 标记为准（老用户此前随机密码建号、从未设过，标记缺失即视为未设）
    let needsPasswordSetup: boolean;
    if (isNewUser) {
      needsPasswordSetup = true;
    } else {
      const pwSet = (existing as { app_metadata?: { password_set?: boolean } } | null)
        ?.app_metadata?.password_set;
      needsPasswordSetup = !pwSet;
    }
    if (existing) {
      // 已注册：更新临时密码并规范化手机号格式，随后走登录
      const { error: updateErr } = await supabase.auth.admin.updateUserById(existing.id, {
        phone: normalized,
        phone_confirm: true,
        password: tempPassword,
      });
      if (updateErr) {
        console.error("Update user error:", updateErr);
        return new Response(
          JSON.stringify({ ok: false, error: `账号更新失败：${updateErr.message}` }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      userId = existing.id;
    } else {
      const { data: created, error: createErr } = await supabase.auth.admin.createUser({
        phone: normalized,
        phone_confirm: true,
        password: tempPassword,
        app_metadata: { password_set: false },
      });
      if (createErr || !created?.user) {
        if (createErr && /already|exists|registered/i.test(createErr.message)) {
          // 并发注册刚创建：再查一次
          const justCreated = target ? await findUserByPhone(target) : null;
          if (justCreated) {
            const { error: updErr } = await supabase.auth.admin.updateUserById(justCreated.id, {
              phone: normalized,
              phone_confirm: true,
              password: tempPassword,
              app_metadata: { password_set: false },
            });
            if (updErr) {
              console.error("Fallback update error:", updErr);
              return new Response(
                JSON.stringify({ ok: false, error: `账号更新失败：${updErr.message}` }),
                { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
              );
            }
            userId = justCreated.id;
            isNewUser = false; // 并发刚创建的账号，实为已注册用户
          } else {
            console.error("Create user error:", createErr);
            return new Response(
              JSON.stringify({ ok: false, error: `账号创建失败：${createErr.message}` }),
              { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
            );
          }
        } else {
          console.error("Create user error:", createErr);
          return new Response(
            JSON.stringify({ ok: false, error: `账号创建失败：${createErr?.message ?? "未知错误"}` }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }
      }
      if (!userId && created?.user) userId = created.user.id;
    }

    // 用临时密码在 Edge Function 内部登录，拿到合法 session 后返回给前端
    const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
      phone: normalized,
      password: tempPassword,
    });
    if (signInErr || !signInData?.session) {
      const signInMsg = (signInErr && (signInErr as { message?: string }).message) || "未返回 session";
      console.error("Sign in error:", signInErr);
      return new Response(JSON.stringify({ ok: false, error: `登录态签发失败：${signInMsg}` }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 诊断日志：新注册用户应在登录后跳「设置密码」页；若 needsPasswordSetup 异常会导致直接进主页
    console.log(`[verify] isNewUser=${isNewUser} needsPasswordSetup=${needsPasswordSetup} existing=${!!existing} phone=${normalized}`);

    return new Response(
      JSON.stringify({
        access_token: signInData.session.access_token,
        refresh_token: signInData.session.refresh_token,
        isNewUser,
        needsPasswordSetup,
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
