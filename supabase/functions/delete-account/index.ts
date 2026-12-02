import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.110.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const bucket = "clothing-images";
const pageSize = 100;
const tables = [
  "wardrobe", "outfits", "favorites", "clothing_items",
  "custom_scenes", "custom_categories", "custom_materials",
];

serve(async (req) => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "请求方式不支持" }, 405);

  try {
    const authHeader = req.headers.get("authorization") || "";
    const token = /^Bearer\s+(.+)$/i.exec(authHeader)?.[1];
    if (!token) return json({ ok: false, error: "未登录，请先登录" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabase = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    // 身份只取自 Auth 验证结果，忽略请求体中的 uid/phone。
    const { data, error: authError } = await supabase.auth.getUser(token);
    if (authError || !data.user) {
      return json({ ok: false, error: "登录态无效，请重新登录" }, 401);
    }
    const sessionClaims = JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));
    const { data: sessionActive, error: sessionError } = await supabase.rpc("is_account_session_active", { session_id: sessionClaims.session_id || null, account_id: sessionClaims.sub });
    if (sessionError || !sessionActive) return new Response(JSON.stringify({error:"登录已失效，请重新登录"}), {status:401,headers:{...corsHeaders,"Content-Type":"application/json"}});
    const now=Math.floor(Date.now()/1000);
    const recentProof=Array.isArray(sessionClaims.amr)&&sessionClaims.amr.some((proof:{method:string;timestamp:number})=>
      ["password","otp","totp"].includes(proof.method)&&Number.isFinite(proof.timestamp)&&proof.timestamp<=now&&now-proof.timestamp<900);
    if(!recentProof)return json({ok:false,error:"为保护衣橱数据，请先重新登录验证身份，再进行注销"},403);
    // Revoke before listing media, so queued client writes cannot create new
    // accessible records while deletion is collecting the account's assets.
    const {error: revokeError}=await supabase.auth.admin.signOut(token,"global");
    if(revokeError)return json({ok:false,error:"暂时无法保护账号注销操作，请稍后重新登录再试"},503);
    const user = data.user;
    const phoneDigits = (user.phone || "").replace(/\D/g, "");
    const barePhone = /^(?:86)?(1\d{10})$/.exec(phoneDigits)?.[1];
    const phones = barePhone
      ? [barePhone, `86${barePhone}`, `+86${barePhone}`]
      : user.phone ? [user.phone] : [];
    const profileIds = [...new Set([user.id, ...phones])];

    // 所有读取和文件清理先于行删除，失败后仍保留用于重试的图片引用。
    const scopes = tables.map((table) => ({
      table, ids: table === "clothing_items" ? profileIds : [user.id],
    }));
    scopes.push({ table: "profiles", ids: profileIds });
    const existingScopes: typeof scopes = [];
    const records: Record<string, unknown>[] = [];
    const itemIds = new Set<string>();
    for (const scope of scopes) {
      let exists = true;
      for (let offset = 0; ; offset += pageSize) {
        const { data: rows, error } = await supabase.from(scope.table)
          .select("*").in("user_id", scope.ids)
          .order(["outfits", "favorites"].includes(scope.table) ? "date" : "id")
          .range(offset, offset + pageSize - 1);
        // 部分历史部署没有可选业务表。仅忽略明确的缺表错误。
        if (error?.code === "42P01" || error?.code === "PGRST205") {
          exists = false;
          break;
        }
        if (error) throw new Error(`读取 ${scope.table} 失败: ${error.code}`);
        for (const row of rows || []) {
          records.push(row);
          if (["wardrobe", "clothing_items"].includes(scope.table) &&
              typeof row.id === "string" && /^[\w-]+$/.test(row.id)) {
            itemIds.add(row.id);
          }
        }
        if (!rows || rows.length < pageSize) break;
      }
      if (exists) existingScopes.push(scope);
    }

    const storage = supabase.storage.from(bucket);
    const paths = new Set<string>();
    const prefix = `${supabaseUrl}/storage/v1/object/public/${bucket}/`;
    // 兼容历史图片以单品 ID 存目录、AI 结果在根目录，以及头像目录。
    function collectImages(value: unknown) {
      if (typeof value === "string" && value.startsWith(prefix)) {
        const path = decodeURIComponent(value.slice(prefix.length).split("?")[0]);
        if (!path.includes("..") && !path.startsWith("/")) paths.add(path);
      } else if (Array.isArray(value)) {
        value.forEach(collectImages);
      } else if (value && typeof value === "object") {
        Object.values(value).forEach(collectImages);
      }
    }
    records.forEach(collectImages);

    async function listDirectory(directory: string) {
      for (let offset = 0; ; offset += pageSize) {
        const { data: files, error } = await storage.list(directory, {
          limit: pageSize, offset, sortBy: { column: "name", order: "asc" },
        });
        if (error) throw new Error(`读取图片目录失败: ${error.message}`);
        for (const file of files || []) {
          const path = `${directory}/${file.name}`;
          if (file.id) paths.add(path);
          else await listDirectory(path);
        }
        if (!files || files.length < pageSize) break;
      }
    }
    for (const directory of new Set([...profileIds, ...itemIds])) {
      await listDirectory(directory);
    }
    // uploadAvatar 使用 avatars/<profileId>.jpg。
    for (const id of profileIds) paths.add(`avatars/${id}.jpg`);

    const imagePaths = [...paths];
    const unverifiedPaths: string[] = [];
    for (let offset = 0; offset < imagePaths.length; offset += pageSize) {
      const candidates = imagePaths.slice(offset, offset + pageSize);
      // 数据行中可以填写第三方图片链接，不能仅凭链接删除其他用户的图片。
      const { data: owned, error: ownershipError } = await supabase.rpc("account_owned_media_paths", {
        account_id: user.id, candidate_paths: candidates,
      });
      if (ownershipError) throw new Error(`核实图片归属失败: ${ownershipError.code}`);
      const media = (owned || []) as { name: string; owned: boolean }[];
      const ownedPaths = media.filter((file) => file.owned).map((file) => file.name);
      unverifiedPaths.push(...media.filter((file) => !file.owned).map((file) => file.name));
      if (ownedPaths.length) {
        const { error } = await storage.remove(ownedPaths);
        if (error) throw new Error(`删除图片失败: ${error.message}`);
      }
    }

    if (unverifiedPaths.length) {
      const { error } = await supabase.from("account_deletion_media_reviews").upsert({
        account_id: user.id, storage_paths: unverifiedPaths,
      });
      if (error) throw new Error(`保存历史图片清理请求失败: ${error.code}`);
    }

    for (const scope of existingScopes) {
      const { error } = await supabase.from(scope.table).delete().in("user_id", scope.ids);
      if (error) throw new Error(`删除 ${scope.table} 失败: ${error.code}`);
    }
    if (phones.length) {
      // Preserve anonymous charge reservations so account deletion cannot reset
      // the application's SMS spend cap. Remove the phone and usable challenge.
      const { error: dispatchError } = await supabase.from("sms_dispatches").update({phone:"deleted",code_hash:"",attempts:5,expires_at:new Date().toISOString(),consumed_at:new Date().toISOString()}).in("phone", phones);
      if(dispatchError)throw dispatchError;
      const {error: limitError}=await supabase.from("auth_request_limits").delete().in("bucket",phones.map(p=>"verify:"+p));
      if(limitError)throw limitError;
      const { error } = await supabase.from("sms_verification_codes").delete().in("phone", phones);
      if (error) throw new Error(`删除验证码失败: ${error.code}`);
    }
    const { error: deleteError } = await supabase.auth.admin.deleteUser(user.id);
    if (deleteError) throw new Error(`删除账号失败: ${deleteError.message}`);
    return json({
      ok: true,
      warning: unverifiedPaths.length
        ? `账号已注销，部分历史图片已登记人工核实清理。请联系 what2wear@163.com，提供请求号 ${user.id}。`
        : undefined,
    });
  } catch (error) {
    console.error("[delete-account]", error instanceof Error ? error.message : "unknown error");
    return json({ ok: false, error: "注销未完成，请重试；如仍失败请联系 what2wear@163.com" }, 500);
  }
});
