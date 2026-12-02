// Retired legacy endpoint. Current app processing runs on-device with bundled resources.
// No current client calls this endpoint; keep an explicit response for older integrations.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status: number) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") || "")?.[1];
  if (!token) return json({ error: "请先登录" }, 401);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return json({ error: "登录态已失效" }, 401);
    const sessionClaims = JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));
    const { data: sessionActive, error: sessionError } = await sb.rpc("is_account_session_active", { session_id: sessionClaims.session_id || null, account_id: sessionClaims.sub });
    if (sessionError || !sessionActive) return new Response(JSON.stringify({error:"登录已失效，请重新登录"}), {status:401,headers:{...corsHeaders,"Content-Type":"application/json"}});
  return json({ code: "LOCAL_PROCESSING_REQUIRED", error: "旧版云端抠图已停止使用，请更新应用后使用本机抠图与手动修整。" }, 410);
});
