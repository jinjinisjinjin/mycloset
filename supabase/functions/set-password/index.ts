import { createClient } from "https://esm.sh/@supabase/supabase-js@2.110.0";
const corsHeaders={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:corsHeaders});
 if(req.method!=="POST")return json({ok:false,error:"不支持此操作"},405);
 try {
  const token=/^Bearer\s+(.+)$/i.exec(req.headers.get("authorization")||"")?.[1];
  if(!token)return json({ok:false,error:"请先登录"},401);
  const url=Deno.env.get("SUPABASE_URL")!;
  const admin=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:userData,error:userError}=await admin.auth.getUser(token);
  if(userError||!userData.user)return json({ok:false,error:"登录已失效，请重新登录"},401);
  const claims=JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));
  const {data:active,error:sessionError}=await admin.rpc("is_account_session_active",{session_id:claims.session_id||null,account_id:userData.user.id});
  if(sessionError||!active)return json({ok:false,error:"登录已失效，请重新登录"},401);
  const {password,oldPassword}=await req.json();
  if(typeof password!=="string"||password.length<8||password.length>128||!/[a-zA-Z]/.test(password)||!/\d/.test(password))return json({ok:false,error:"密码需为8至128位，且同时包含字母和数字"},400);
  const recentSms=Array.isArray(claims.amr)&&claims.amr.some((proof:{method:string;timestamp:number})=>proof.method==="otp"&&Number.isFinite(proof.timestamp)&&proof.timestamp<=Date.now()/1000&&Date.now()/1000-proof.timestamp<900);
  if(!oldPassword&&!recentSms)return json({ok:false,error:"请输入原密码，或先通过短信验证重置密码"},400);
  const client=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!,{auth:{autoRefreshToken:false,persistSession:false}});
  const phone=userData.user.phone;
  if(!phone)return json({ok:false,error:"请使用手机号账号修改密码"},400);
  if(oldPassword){
   const {data:check,error:checkError}=await client.auth.signInWithPassword({phone,password:oldPassword});
   if(checkError||check.user?.id!==userData.user.id)return json({ok:false,error:"原密码错误"},400);
   // Do not leave the short-lived password-verification session behind.
   if(check.session)await admin.auth.admin.signOut(check.session.access_token,"local");
  }
  // Revoke while the verified token is still current; the password update itself
  // can invalidate its authentication timestamp before a later signOut call.
  const {error:revokeError}=await admin.auth.admin.signOut(token,"global");
  if(revokeError)return json({ok:false,error:"暂时无法退出旧设备，请稍后重试"},503);
  const {error:updateError}=await admin.auth.admin.updateUserById(userData.user.id,{password,app_metadata:{password_set:true}});
  if(updateError)return json({ok:false,error:"密码修改未完成，请重新登录后重试"},503);
  const {data:next,error:signError}=await client.auth.signInWithPassword({phone,password});
  if(signError||!next.session)return json({ok:true,requiresLogin:true});
  return json({ok:true,access_token:next.session.access_token,refresh_token:next.session.refresh_token});
 }catch{return json({ok:false,error:"密码设置服务暂不可用，请稍后重试"},503);}
});
