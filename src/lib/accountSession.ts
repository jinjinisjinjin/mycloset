import { sb } from "./supabase";
import { syncScope } from "./syncPreference";
/** Check revocation before any cloud read: RLS returning [] for an invalid token
 * must never be mistaken for a legitimately empty account and replace local data. */
export async function accountSession() {
  if(!navigator.onLine)return null;
  const {data:{session},error}=await sb.auth.getSession();
  if(error)throw new Error("登录状态暂不可用，本机数据已保留");
  if(!session)return null;
  const {data:active,error:checkError}=await sb.rpc("is_current_session_active");
  if(checkError||active!==true)throw new Error("登录已失效或无法验证，请检查网络并重新登录。本机数据已保留");
  const phone=(session.user.phone||"").replace(/\D/g,"");
  const scope=syncScope();
  if(![session.user.id,phone,"+"+phone,phone.slice(-11)].includes(scope))throw new Error("账号切换中，请稍后重试");
  return session;
}
