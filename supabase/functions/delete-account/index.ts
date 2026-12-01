import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  try {
    // 该函数启用 JWT 校验：只有登录用户本人能注销。
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return json({ ok: false, error: "未登录，请先登录" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return json({ ok: false, error: "登录态无效，请重新登录" }, 401);
    }
    const user = userData.user;
    const uid = user.id;
    const phone = user.phone || null;

    // profiles.user_id 历史上有两种存法：auth.uid() 的字符串，或手机号。
    // 两张表都要删，用 OR 覆盖两种格式。
    const tables = ["wardrobe", "outfits", "favorites", "clothing_items"];
    for (const table of tables) {
      const { error } = await supabase.from(table).delete().eq("user_id", uid);
      if (error) console.error(`[delete-account] delete ${table} failed:`, error.message);
    }
    if (uid) {
      await supabase.from("profiles").delete().eq("user_id", uid);
    }
    if (phone) {
      await supabase.from("profiles").delete().eq("user_id", phone);
      await supabase.from("sms_verification_codes").delete().eq("phone", phone);
    }

    // 删除存储桶中该用户目录下的图片（路径前缀通常是 uid/ 或 phone/）
    const prefixes = [uid, phone].filter(Boolean) as string[];
    for (const prefix of prefixes) {
      const { data: files } = await supabase.storage.from("clothing-images").list(prefix);
      if (files && files.length) {
        const paths = files.map((f) => `${prefix}/${f.name}`);
        const { error: rmErr } = await supabase.storage.from("clothing-images").remove(paths);
        if (rmErr) console.error("[delete-account] storage remove failed:", rmErr.message);
      }
    }

    // 最后删除 auth.users 本体（service_role 才有权限）
    const { error: delUserErr } = await supabase.auth.admin.deleteUser(uid);
    if (delUserErr) {
      console.error("[delete-account] delete auth user failed:", delUserErr.message);
      return json({ ok: false, error: "账号删除失败，请稍后重试" }, 500);
    }

    return json({ ok: true });
  } catch (error) {
    console.error("[delete-account] unexpected error:", error);
    return json({ ok: false, error: "服务异常，请稍后重试" }, 500);
  }
});
