import type {Session} from '@supabase/supabase-js';
/** Offline display only. Server permissions are always checked separately. */
export function cachedStandardSession(raw:string|null):Session|null{
 try{
  const value=JSON.parse(raw||'null');
  if(!value||typeof value.access_token!=='string'||typeof value.refresh_token!=='string'||value.refresh_token.includes('.')||typeof value.user?.id!=='string')return null;
  const payload=JSON.parse(atob(value.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
  if(typeof payload.session_id!=='string'||payload.sub!==value.user.id)return null;
  return value as Session;
 }catch{return null;}
}
