import { isProfilePending } from "@/lib/profileSync";
import { useEffect,useState } from 'react';
import { syncScope } from '@/lib/syncPreference';
import { readStored,stringList } from '@/lib/storageIntegrity';
import { configurationPending,syncConfiguration } from '@/lib/configurationSync';
import { syncLocalToCloud } from '@/lib/storage';
export default function AccountSyncStatus(){
 const [,refresh]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{const timer=setInterval(()=>refresh(v=>v+1),2000);return()=>clearInterval(timer);},[]);
 const scope=syncScope();
 const wardrobe=readStored<string[]>('sk_pending_wardrobe_'+scope,stringList,[]).length+readStored<string[]>('sk_deleted_ids_'+scope,stringList,[]).length;
 const pending=(kind:string)=>localStorage.getItem('sk_pending_'+kind+'_'+scope)!==null;
 return <div className="bg-white rounded-xl p-4 mb-3 space-y-2 text-sm">
  <p className="font-medium">数据同步状态</p>
  <p>个人资料：{isProfilePending(scope)?"待同步":"无待同步项"}</p>
  <p>衣物：{wardrobe?`待同步 ${wardrobe} 项`:'无待同步项'}</p><p>穿搭：{pending('outfits')?'待同步':'无待同步项'}</p><p>收藏：{pending('favorites')?'待同步':'无待同步项'}</p><p>自定义设置：{configurationPending()?'待同步':'无待同步项'}</p>
  <p className="text-xs text-muted-foreground">无待同步项表示本机没有排队更改；可点重试检查网络和登录状态。</p>
  <button disabled={busy} className="underline" onClick={async()=>{
   setBusy(true);setMessage('');try{await syncConfiguration();const result=await syncLocalToCloud(true);setMessage(result.failed?'部分数据仍待同步，本机数据已保留':'同步检查完成');}catch(e){setMessage(e instanceof Error?e.message:'同步失败，本机数据已保留');}finally{setBusy(false);refresh(v=>v+1);}
  }}>{busy?'检查中…':'重试同步'}</button>{message&&<p role="status" className="text-xs">{message}</p>}
 </div>;
}
