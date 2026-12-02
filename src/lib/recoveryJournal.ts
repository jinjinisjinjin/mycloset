import { syncScope } from "./syncPreference";
import { clothingList,outfitList,favoriteList,readStored,stringList,record } from "./storageIntegrity";
/** Durable pre-import snapshots live separately from disposable image caches. */
const DB='closet_recovery';
export interface RecoverySnapshot{id:string;createdAt:string;reason:string;owner:string;values:Record<string,string|null>}
async function open(){return new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('snapshots',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function preserveRecoverySnapshot(values:Record<string,string|null>,reason:string,owner:string):Promise<string>{
 const db=await open();const id=crypto.randomUUID();
 try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('snapshots','readwrite');tx.objectStore('snapshots').add({id,createdAt:new Date().toISOString(),reason,owner,values});tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});return id;}
 finally{db.close();}
}
async function snapshots(){const db=await open();try{return await new Promise<RecoverySnapshot[]>((resolve,reject)=>{const tx=db.transaction('snapshots');const r=tx.objectStore('snapshots').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{db.close();}}
export async function listRecoverySnapshots(owner:string){return (await snapshots()).filter(v=>v.owner===owner&&v.reason==='before-backup-import').sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(({id,createdAt})=>({id,createdAt}));}
export async function restoreRecoverySnapshot(id:string,owner:string,queueSync=false){
 const snapshot=(await snapshots()).find(v=>v.id===id&&v.owner===owner);if(!snapshot)throw new Error('没有找到此账号的恢复记录');
 if(queueSync){
  const scope=syncScope();const lock=crypto.randomUUID();
  if(localStorage.getItem('sk_restore_write_lock'))throw new Error('另一个恢复操作尚未结束');
  localStorage.setItem('sk_restore_write_lock',lock);
  try{
   const values:Record<string,string>={};
   const parse=(raw:string|null|undefined,validate:(v:unknown)=>boolean):Record<string,unknown>[]=>{
    const v=JSON.parse(raw||'[]');if(!validate(v))throw new Error('此恢复记录包含异常原始数据，请使用完整备份恢复');return v;
   };
   for(const [kind,validate] of [['wardrobe',clothingList],['outfits',outfitList],['favorites',favoriteList]] as const){
    const key=`sk_${kind}_${scope}`;if(snapshot.values[key]===undefined||snapshot.values[key]===null)continue;
    const old=parse(snapshot.values[key],validate),current=readStored<Record<string,unknown>[]>(key,validate,[]);
    const identity=(v:Record<string,unknown>)=>String(kind==='wardrobe'?v.id:kind==='favorites'?(v.favoritedAt||v.date+'T00:00:00.000Z'):v.date);
    // A recovery point may predate downloading another device's records. Never
    // infer cloud deletions from the difference between two local snapshots.
    const merged=[...new Map([...old,...current].map(v=>[identity(v),v])).values()];
    const retained=new Set(merged.map(identity));values[key]=JSON.stringify(merged);
    if(kind==='wardrobe'){
     values['sk_pending_wardrobe_'+scope]=JSON.stringify([...retained]);
     values['sk_deleted_ids_'+scope]=JSON.stringify(readStored<string[]>('sk_deleted_ids_'+scope,stringList,[]).filter(v=>!retained.has(v)));
     values['sk_wardrobe_revision_'+scope]=crypto.randomUUID();
    }else{
     const version=crypto.randomUUID();const pending=readStored<{deleted:string[]}>('sk_pending_'+kind+'_'+scope,v=>record(v)&&stringList(v.deleted),{deleted:[]});
     values['sk_pending_'+kind+'_'+scope]=JSON.stringify({version,deleted:pending.deleted.filter(v=>!retained.has(v))});values['sk_records_revision_'+kind+'_'+scope]=version;
    }
   }
   for(const prefix of ['sk_custom_categories_','sk_custom_materials_','sk_custom_scenes_','sk_custom_styles_']){
    const key=prefix+scope;if(snapshot.values[key]===undefined||snapshot.values[key]===null)continue;
    const old=JSON.parse(snapshot.values[key]!);if(!stringList(old))throw new Error('恢复记录中的设置异常');
    values[key]=JSON.stringify([...new Set([...old,...readStored<string[]>(key,stringList,[])])]);
   }
   const before=Object.fromEntries(Object.keys(values).map(key=>[key,localStorage.getItem(key)]));
   await preserveRecoverySnapshot(before,'before-backup-import',owner);
   const targetId=await preserveRecoverySnapshot(values,'recovery-target',owner);
   if(scope!==syncScope())throw new Error('账号已切换，恢复已取消');
   localStorage.setItem('sk_import_in_progress',JSON.stringify({id:targetId,owner}));
   await restoreRecoverySnapshot(targetId,owner);
  }finally{
   if(localStorage.getItem('sk_restore_write_lock')===lock)localStorage.removeItem('sk_restore_write_lock');
   window.dispatchEvent(new Event('storage-integrity-changed'));window.dispatchEvent(new Event('online'));
  }
  return;
 }
 for(const [key,value] of Object.entries(snapshot.values)){
  if(!key.startsWith('sk_')||/^sk_(auth_|saved_accounts)/.test(key))throw new Error('恢复记录包含不支持的内容');
  if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);
 }
 localStorage.removeItem('sk_import_in_progress');
}
export async function recoverInterruptedImport(){
 const raw=localStorage.getItem('sk_import_in_progress');if(!raw){localStorage.removeItem('sk_restore_write_lock');return;}
 const {id,owner}=JSON.parse(raw);await restoreRecoverySnapshot(id,owner);localStorage.removeItem('sk_restore_write_lock');
}
export async function clearRecoverySnapshots():Promise<void>{const db=await open();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('snapshots','readwrite');tx.objectStore('snapshots').clear();tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});}finally{db.close();}}
