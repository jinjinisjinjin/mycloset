import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.110.0";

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

// 生成一个随机临时密码，仅用于「未设密码」账号的内部签发 session
function generateTempPassword(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*";
  const arr = new Uint8Array(32);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join("");
}

// 用项目 JWT 密钥自行签发 Supabase 格式的会话 token。
// 用于「已设真实密码」的账号走短信登录时：本环境无 admin createSession 端点，
// 故直接签名一个合法 JWT 返回前端，绝不会改动用户在 auth 里已设的真实密码。
function base64UrlEncode(input: string | Uint8Array): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signJwt(
  payload: Record<string, unknown>,
  secret: string,
  expiresInSec: number,
): Promise<string> {
  const header = { alg: "HS256", typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = { ...payload, iat: now, exp: now + expiresInSec };
  const data = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(fullPayload))}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return `${data}.${base64UrlEncode(new Uint8Array(sig))}`;
}

async function mintSessionTokens(
  userId: string,
  phone: string,
  secret: string,
  supabaseUrl: string,
  adminClient: typeof supabase,
): Promise<{ accessToken: string; refreshToken: string }> {
  const m = /https:\/\/([^.]+)\.supabase\.co/.exec(supabaseUrl);
  const projectRef = m?.[1] ?? "reuwxtgthqnmjagmhrqa";
  const { data: ud } = await adminClient.auth.admin.getUserById(userId);
  const user = ud?.user;
  const baseClaims = {
    sub: userId,
    aud: projectRef,
    ref: projectRef,
    role: "authenticated",
    phone,
    phone_verified: true,
  };
  const accessToken = await signJwt(
    {
      ...baseClaims,
      user_metadata: user?.user_metadata ?? {},
      app_metadata: user?.app_metadata ?? {},
    },
    secret,
    60 * 60 * 24 * 30, // 30 天；本环境无 DB session 可供 refresh，故用较长有效期
  );
  const refreshToken = await signJwt(
    { ...baseClaims, session_id: crypto.randomUUID() },
    secret,
    60 * 60 * 24 * 365,
  );
  return { accessToken, refreshToken };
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

    // 校验通过：立即作废该验证码。
    // 注意：除了把 attempts 标为已用，还要把 expires_at 改成过去时间，
    // 否则 send-sms-code 会把它当成「15 分钟内有效验证码」而拒绝重发，
    // 导致用户登录成功一次后、App 退出再进时无法获取新验证码。
    await supabase
      .from("sms_verification_codes")
      .update({ attempts: 999, expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq("id", row.id);

    // 查找或创建该手机号用户（签发 session 优先用 admin.createSession，不再依赖临时密码）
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
      // 已注册：仅规范化手机号格式，不覆盖用户已设的真实密码（否则密码登录会失效）
      const { error: updateErr } = await supabase.auth.admin.updateUserById(existing.id, {
        phone: normalized,
        phone_confirm: true,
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

    // 签发 session：统一用项目 JWT 密钥自行签发会话 token（已设 / 未设真实密码都走这里）。
    // 关键设计——彻底去掉「临时密码」分支：
    //  - 完全不碰用户在 auth 里已设的真实密码（避免短信登录冲掉密码、导致之后密码登录失效）；
    //  - 未设密码的账号也用自签 token 登录，不再生成随机临时密码覆盖账号密码。
    //    否则用户永远不知道自己的密码、账号密码登录永远失败，且与 needsPasswordSetup 流程互相打架。
    // 这样「短信登录」与「手机号+密码登录」互不干扰：前者永远可用，后者在用户于 App 内设置密码后可用。
    const jwtSecret = Deno.env.get("JWT_SECRET");

    let accessToken: string;
    let refreshToken: string;

    if (jwtSecret) {
      const minted = await mintSessionTokens(userId, normalized, jwtSecret, supabaseUrl, supabase);
      accessToken = minted.accessToken;
      refreshToken = minted.refreshToken;
    } else if (needsPasswordSetup) {
      // 兜底（密钥未配置）：未设密码账号用临时密码签发（无真实密码可冲掉，安全）。
      const tempPassword = generateTempPassword();
      const { error: updErr } = await supabase.auth.admin.updateUserById(userId, { password: tempPassword });
      if (updErr) {
        return new Response(JSON.stringify({ ok: false, error: `登录态签发失败：${updErr.message}` }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { data: si, error: siErr } = await supabase.auth.signInWithPassword({ phone: normalized, password: tempPassword });
      if (siErr || !si?.session) {
        const siMsg = (siErr && (siErr as { message?: string }).message) || "未返回 session";
        console.error("Sign in error:", siErr);
        return new Response(JSON.stringify({ ok: false, error: `登录态签发失败：${siMsg}` }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      accessToken = si.session.access_token;
      refreshToken = si.session.refresh_token;
    } else {
      // 兜底（密钥未配置 + 已设密码）：引导其使用密码登录
      return new Response(
        JSON.stringify({ ok: false, code: "USE_PASSWORD", error: "该账号已设置密码，请使用密码登录" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const signInData = { session: { access_token: accessToken, refresh_token: refreshToken } };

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
