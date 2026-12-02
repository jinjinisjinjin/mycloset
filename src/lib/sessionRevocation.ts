import type {Session} from '@supabase/supabase-js';
import {getSessionItem,setSessionItem,removeSessionItem} from './sessionStorage';
const KEY='sk_auth_pending_revocations';
const base=import.meta.env.VITE_SUPABASE_URL;
const apikey=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY??import.meta.env.VITE_SUPABASE_ANON_KEY;
type Revocation=Pick<Session,'access_token'|'refresh_token'>;
let running:Promise<boolean>|undefined;
async function readQueue():Promise<Revocation[]>{
 try{const v=JSON.parse(await getSessionItem(KEY)||'[]');return Array.isArray(v)?v.filter(x=>typeof x?.access_token==='string'&&typeof x?.refresh_token==='string'):[];}catch{return [];}
}
let writes:Promise<unknown>=Promise.resolve();
function updateQueue(change:(queue:Revocation[])=>Revocation[]):Promise<Revocation[]>{
 const mutate=async()=>{const next=change(await readQueue());if(next.length)await setSessionItem(KEY,JSON.stringify(next));else await removeSessionItem(KEY);return next;};
 const operation=()=>typeof navigator.locks?.request==='function'?navigator.locks.request('closet-session-revocation',mutate):mutate();
 const result=writes.catch(()=>{}).then(operation);writes=result;return result;
}
async function request(path:string,access?:string,body?:unknown){
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),4000);
 try{return await fetch(base+'/auth/v1/'+path,{method:'POST',headers:{apikey,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},body:JSON.stringify(body||{}),signal:abort.signal});}finally{clearTimeout(timer);}
}
export async function flushPendingRevocations():Promise<boolean>{
 if(running)return running;
 const run=async()=>{
  await writes.catch(()=>{});
  const queue=await readQueue();if(!queue.length)return true;if(!navigator.onLine)return false;
  const remaining:Revocation[]=[];
  for(const item of queue){
   try{
    let response=await request('logout?scope=local',item.access_token);
    if(response.status===401||response.status===403){
     const refreshed=await request('token?grant_type=refresh_token',undefined,{refresh_token:item.refresh_token});
     if(refreshed.status===400||refreshed.status===401||refreshed.status===403)continue;
     if(!refreshed.ok){remaining.push(item);continue;}
     const session=await refreshed.json();response=await request('logout?scope=local',session.access_token);
     if(!response.ok&&response.status!==404){remaining.push({access_token:session.access_token,refresh_token:session.refresh_token});continue;}
    }
    if(!response.ok&&response.status!==404)remaining.push(item);
   }catch{remaining.push(item);}
  }
  // Include revocations queued while this batch was on the network.
  const processed=new Set(queue.map(x=>x.refresh_token));
  const next=await updateQueue(current=>[...remaining,...current.filter(x=>!processed.has(x.refresh_token))]);
  return next.length===0;
 };
 running=run();try{return await running;}finally{running=undefined;}
}
export async function queueSessionRevocation(session:Session):Promise<boolean>{
 await updateQueue(queue=>queue.some(x=>x.refresh_token===session.refresh_token)?queue:[...queue,{access_token:session.access_token,refresh_token:session.refresh_token}]);
 return flushPendingRevocations();
}
