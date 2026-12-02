import { createClient } from "https://esm.sh/@supabase/supabase-js@2.110.0";
const corsHeaders={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:corsHeaders});
 if(req.method!=="POST")return json({ok:false,error:"不支持此操作"},405);
 try {
  const {phone,code}=await req.json();
  const national=typeof phone==="string"?phone.trim().replace(/^\+86/,""):"";
  if(!/^1[3-9]\d{9}$/.test(national)||typeof code!=="string"||!/^\d{6}$/.test(code))return json({ok:false,error:"请填写正确的手机号和6位验证码"},400);
  const url=Deno.env.get("SUPABASE_URL")!;
  const admin=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:allowed,error:rateError}=await admin.rpc("check_auth_request_limit",{bucket_key:"verify:+86"+national,max_requests:30,window_seconds:3600});
  if(rateError||!allowed)return json({ok:false,error:"验证过于频繁，请稍后重试或使用密码登录"},429);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(code))),b=>b.toString(16).padStart(2,"0")).join("");
  const {data:challenge,error:challengeError}=await admin.rpc("consume_sms_challenge",{target_phone:"+86"+national,target_hash:hash});
  if(challengeError||!challenge?.ok)return json({ok:false,error:challenge?.error||"验证暂不可用，请稍后重试"},400);
  // GoTrue owns session creation, refresh-token rotation, OTP invalidation and AMR.
  // Never change the user's existing password to obtain an SMS session.
  const client=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await client.auth.verifyOtp({phone:"+86"+national,token:code,type:"sms"});
  if(error||!data.session||!data.user)return json({ok:false,error:"验证码已失效，请重新获取"},400);
  return json({ok:true,access_token:data.session.access_token,refresh_token:data.session.refresh_token,isNewUser:!data.user.app_metadata?.password_set,needsPasswordSetup:!data.user.app_metadata?.password_set});
 }catch{return json({ok:false,error:"验证服务暂不可用，请稍后重试"},503);}
});
