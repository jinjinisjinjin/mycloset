import { createClient } from "https://esm.sh/@supabase/supabase-js@2.110.0";
const corsHeaders={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
Deno.serve(async (req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:corsHeaders});
 if(req.method!=="POST")return json({ok:false,error:"不支持此操作"},405);
 try {
  const {phone}=await req.json();
  const national=typeof phone==="string"?phone.trim().replace(/^\+86/,""):"";
  if(!/^1[3-9]\d{9}$/.test(national))return json({ok:false,error:"手机号格式不正确"},400);
  const url=Deno.env.get("SUPABASE_URL")!;
  const admin=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
  // Trusted gateway supplies X-Forwarded-For. Hash addresses; do not store raw IPs.
  const ip=(req.headers.get("x-forwarded-for")||"unknown").split(",").pop()!.trim();
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")+ip));
  const bucket=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
  const {data:allowed,error:rateError}=await admin.rpc("check_auth_request_limit",{bucket_key:"send:"+bucket,max_requests:10,window_seconds:3600});
  if(rateError||!allowed)return json({ok:false,error:"操作过于频繁，请稍后重试或使用密码登录"},429);
  const client=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
  const {error}=await client.auth.signInWithOtp({phone:"+86"+national});
  if(error){
   const message=/60|frequency|rate|频繁|等待|上限|名额/.test(error.message)?"验证码请求过于频繁或名额已用完，请稍后重试或使用密码登录":"短信服务暂不可用，请稍后重试，或使用密码登录";
   return json({ok:false,error:message},error.status===429?429:503);
  }
  return json({ok:true});
 } catch {return json({ok:false,error:"无法连接登录服务，请稍后重试"},503);}
});
