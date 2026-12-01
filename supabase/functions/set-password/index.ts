import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// 密码强度：至少 8 位，且同时包含字母和数字
function validatePassword(pw: string): string | null {
  if (!pw || typeof pw !== "string") return "请输入密码";
  if (pw.length < 8) return "密码至少 8 位";
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return "密码需同时包含字母和数字";
  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  try {
    // 该函数启用 JWT 校验：必须是已登录用户。客户端调用时会自动附带会话令牌。
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) {
      return new Response(JSON.stringify({ ok: false, error: "未登录，请先登录" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 用传入的 JWT 向 Auth 服务换取用户身份，确认调用者合法
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ ok: false, error: "登录态无效，请重新登录" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { password, oldPassword } = await req.json();
    const pwErr = validatePassword(password);
    if (pwErr) {
      return new Response(JSON.stringify({ ok: false, error: pwErr }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 已设密码账号免原密码重置时，必须刚完成短信验证。
    const claims = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
    const recentSmsVerification = claims.aud === projectRef &&
      typeof claims.iat === "number" && Math.floor(Date.now() / 1000) - claims.iat < 15 * 60;
    if (userData.user.app_metadata?.password_set === true && !oldPassword && !recentSmsVerification) {
      return new Response(JSON.stringify({ ok: false, error: "请输入原密码，或先通过短信验证重置密码" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 修改密码（manage 模式）必须校验原密码：用 anon key 以「手机号 + 原密码」登录，
    // 登录成功即说明原密码正确；失败则拒绝修改，避免他人拿到已解锁手机直接改密码。
    if (oldPassword) {
      const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
      const phone = userData.user.phone;
      if (!anonKey || !phone) {
        return new Response(
          JSON.stringify({ ok: false, error: "服务配置异常，请稍后重试" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      const anonClient = createClient(supabaseUrl, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error: signInErr } = await anonClient.auth.signInWithPassword({ phone, password: oldPassword });
      if (signInErr) {
        return new Response(
          JSON.stringify({ ok: false, error: "原密码错误" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
    }

    const { error: updateErr } = await supabase.auth.admin.updateUserById(userData.user.id, {
      password,
      app_metadata: { password_set: true },
    });
    if (updateErr) {
      console.error("set-password update error:", updateErr);
      return new Response(
        JSON.stringify({ ok: false, error: `密码设置失败：${updateErr.message}` }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("set-password error:", e);
    return new Response(
      JSON.stringify({ ok: false, error: e instanceof Error ? e.message : "未知错误" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
