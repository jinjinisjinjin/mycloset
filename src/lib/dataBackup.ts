import { cachedStandardSession } from "./cachedSession";
import { getSessionItem } from "./sessionStorage";
import { AUTH_STORAGE_KEY } from "./supabase";
import { fetchBackupImage } from './backupImage';
import { recordDiagnostic } from './diagnostics';
import { Capacitor } from '@capacitor/core';
import { Filesystem,Directory } from '@capacitor/filesystem';
import { sb } from './supabase';
import { NativeDataProtection } from './nativeDataProtection';
import { loadWardrobe,loadOutfits,loadFavorites,loadProfile,loadSettings,loadProfiles,loadPosts } from './store';
import { localConfiguration,CONFIG_KEYS } from './configurationSync';
import { syncScope } from './syncPreference';
import { resolveImageSrc,cacheImage,removeCachedImage,getCachedBlob } from './imageCache';
import { assertStorageHealthy,damagedStorageKeys,readStored,clothingList,outfitList,favoriteList,record,stringList } from './storageIntegrity';
import { preserveRecoverySnapshot } from './recoveryJournal';
import { packBackup,unpackBackup,digest,encryptBackup,decryptBackup,type BackupData,type DecodedBackup } from './backupFormat';
const imageKeys=new Set(['imageUrl','transparentUrl','rendered3dUrl','thumbnail','avatarUrl','photoUrl','digitalAvatarUrl']);
async function mapImages(value:unknown,map:(source:string)=>Promise<string>):Promise<unknown>{
 if(Array.isArray(value)){const result=[];for(const item of value)result.push(await mapImages(item,map));return result;}
 if(value&&typeof value==='object'){
  const out:Record<string,unknown>={};
  for(const [key,v] of Object.entries(value))out[key]=imageKeys.has(key)&&typeof v==='string'&&v?await map(v):await mapImages(v,map);
  return out;
 }
 return value;
}
async function backupSession(){
 if(localStorage.getItem('sk_auth_logged_out')==='true')return null;
 const scope=syncScope();
 const belongs=(session: {user:{id:string;phone?:string}}|null)=>session&&[session.user.id,(session.user.phone||'').replace(/\D/g,''),'+'+(session.user.phone||'').replace(/\D/g,''),(session.user.phone||'').replace(/\D/g,'').slice(-11)].includes(scope);
 const cached=cachedStandardSession(await getSessionItem(AUTH_STORAGE_KEY));
 if(belongs(cached))return cached;
 const {data}=await sb.auth.getSession();return belongs(data.session)?data.session:null;
}
export async function currentBackupOwner(){return (await backupSession())?.user.id||'guest';}
const ownerId=currentBackupOwner;
export async function createFullBackup(password:string,onProgress:(message:string)=>void=()=>{}):Promise<Uint8Array>{
 const scope=syncScope();const owner=await ownerId();
 const raw={wardrobe:loadWardrobe(),outfits:loadOutfits(),favorites:loadFavorites(),profile:loadProfile(),posts:loadPosts(),preferences:{priceVisible:loadSettings().priceVisible,theme:localStorage.getItem("sk_theme")||"white"},configuration:localConfiguration()};
 assertStorageHealthy();
 const images=new Map<string,Blob>();const sources=new Map<string,string>();
 const data=await mapImages(raw,async source=>{
  if(sources.has(source))return sources.get(source)!;
  onProgress(`正在保存图片 ${images.size+1}`);
  const resolved=await resolveImageSrc(source);if(!resolved){recordDiagnostic('BACKUP_IMAGE_UNAVAILABLE');throw new Error('有图片无法读取，已停止导出，请检查网络后重试');}
  let blob=await fetchBackupImage(resolved);
  if(blob.type==='image/jpg')blob=new Blob([blob],{type:'image/jpeg'});
  const id=await digest(new Uint8Array(await blob.arrayBuffer()));images.set(id,blob);sources.set(source,'asset://'+id);return 'asset://'+id;
 }) as BackupData;
 if(scope!==syncScope()||owner!==await ownerId())throw new Error('账号已切换，备份已取消');
 onProgress('正在加密备份');return encryptBackup(await packBackup(data,owner,images),password);
}
export async function readFullBackup(file:File,password:string):Promise<DecodedBackup>{
 if(file.size>202*1024*1024)throw new Error('备份文件过大');
 return unpackBackup(await decryptBackup(new Uint8Array(await file.arrayBuffer()),password));
}
function merge<T>(backup:T[],current:T[],key:(v:T)=>string):T[]{return [...new Map([...backup,...current].map(v=>[key(v),v])).values()];}
function favoriteKey(v:{favoritedAt?:string;date?:string}){return v.favoritedAt||v.date+'T00:00:00.000Z';}
export async function restoreFullBackup(backup:DecodedBackup):Promise<void>{
 const session=await backupSession();
 const brokenBefore=damagedStorageKeys();
 const scope=brokenBefore.includes('sk_settings') ? ((session?.user.phone||'').replace(/\D/g,'')||session?.user.id||'default') : syncScope();
 const owner=session?.user.id||'guest';
 if(backup.manifest.owner!=='guest'&&backup.manifest.owner!==owner)throw new Error('此备份属于其他账号，请先登录原账号');
 const keys=[`sk_wardrobe_${scope}`,`sk_outfits_${scope}`,`sk_favorites_${scope}`,'sk_profiles','sk_settings','sk_theme',`sk_posts_${scope}`,...Object.values(CONFIG_KEYS).map(prefix=>prefix+scope),`sk_pending_wardrobe_${scope}`,`sk_pending_outfits_${scope}`,`sk_pending_favorites_${scope}`,`sk_deleted_ids_${scope}`,`sk_config_base_${scope}`,`sk_records_revision_outfits_${scope}`,`sk_records_revision_favorites_${scope}`,`sk_wardrobe_revision_${scope}`,`sk_profile_revision_${scope}`,`sk_profile_pending_${scope}`];
 const created:string[]=[];const restoredImages=new Map<string,string>();
 const before:Record<string,string|null>={};const lock=crypto.randomUUID();let committing=false;
 try{
  const source=await mapImages(backup.data,async ref=>{
   const id=ref.slice(8);if(restoredImages.has(id))return restoredImages.get(id)!;
   const blob=backup.images.get(id);if(!blob)throw new Error('备份图片不完整');
   let key='local_restore_'+scope+'_'+id;const cached=await getCachedBlob(key);
   if(cached&&await digest(new Uint8Array(await cached.arrayBuffer()))===id){restoredImages.set(id,'local://'+key);return 'local://'+key;}
   if(cached)key+='_'+crypto.randomUUID();
   await cacheImage(key,blob);created.push(key);restoredImages.set(id,'local://'+key);return 'local://'+key;
  }) as BackupData;
  if((!brokenBefore.includes('sk_settings')&&scope!==syncScope())||owner!==await ownerId())throw new Error('账号已切换，恢复已取消');
  if(localStorage.getItem('sk_restore_write_lock'))throw new Error('另一个恢复操作尚未结束');
  localStorage.setItem('sk_restore_write_lock',lock);
  // Capture the latest accepted edits only after image preparation. A failure
  // before this point must never roll back edits made while images were loading.
  for(const key of new Set([...keys,...damagedStorageKeys()]))before[key]=localStorage.getItem(key);
  const wardrobe=merge(source.wardrobe,readStored<BackupData['wardrobe']>(keys[0],clothingList,[]),v=>v.id);
  const outfits=merge(source.outfits,readStored<BackupData['outfits']>(keys[1],outfitList,[]),v=>v.date);
  const favorites=merge(source.favorites,readStored<BackupData['favorites']>(keys[2],favoriteList,[]),favoriteKey);
  const posts=merge(source.posts.map(p=>({...p,profileId:scope})),loadPosts(),v=>v.id);
  const profile={...source.profile,id:scope,name:source.profile.name||'自己'};
  const profiles=loadProfiles();if(!profiles.some(p=>p.id===scope))profiles.push(profile);
  const mergedProfiles=profiles.map(p=>p.id===scope?(p.name==='自己'&&Object.keys(p).every(k=>['id','name'].includes(k))?profile:{...profile,...p}):p);
  const pendingDeleted=(kind:string)=>readStored<{deleted:string[]}>(`sk_pending_${kind}_${scope}`,v=>record(v)&&stringList(v.deleted),{deleted:[]}).deleted;
  const outfitVersion=crypto.randomUUID(),favoriteVersion=crypto.randomUUID(),profileVersion=crypto.randomUUID();
  const values:Record<string,string>={
   sk_settings:JSON.stringify({...loadSettings(),...(source.preferences?{priceVisible:source.preferences.priceVisible}:{}),activeProfileId:scope}),
   sk_theme:source.preferences?.theme||localStorage.getItem('sk_theme')||'white',
   [`sk_posts_${scope}`]:JSON.stringify(posts),[`sk_config_base_${scope}`]:localStorage.getItem(`sk_config_base_${scope}`)||'{}',
   [keys[0]]:JSON.stringify(wardrobe),[keys[1]]:JSON.stringify(outfits),[keys[2]]:JSON.stringify(favorites),sk_profiles:JSON.stringify(mergedProfiles),
   [`sk_pending_wardrobe_${scope}`]:JSON.stringify(wardrobe.map(v=>v.id)),
   [`sk_pending_outfits_${scope}`]:JSON.stringify({version:outfitVersion,deleted:pendingDeleted('outfits').filter(date=>!outfits.some(v=>v.date===date))}),
   [`sk_records_revision_outfits_${scope}`]:outfitVersion,
   [`sk_pending_favorites_${scope}`]:JSON.stringify({version:favoriteVersion,deleted:pendingDeleted('favorites').filter(key=>!favorites.some(v=>favoriteKey(v)===key))}),
   [`sk_records_revision_favorites_${scope}`]:favoriteVersion,
   [`sk_profile_revision_${scope}`]:profileVersion,[`sk_profile_pending_${scope}`]:profileVersion,
   [`sk_deleted_ids_${scope}`]:JSON.stringify(readStored<string[]>(`sk_deleted_ids_${scope}`,stringList,[]).filter(id=>!wardrobe.some(v=>v.id===id))),
   [`sk_wardrobe_revision_${scope}`]:crypto.randomUUID(),
  };
  const config=localConfiguration(scope);
  for(const [name,prefix] of Object.entries(CONFIG_KEYS))values[prefix+scope]=JSON.stringify([...new Set([...source.configuration[name as keyof typeof config],...config[name as keyof typeof config]])]);
  if(brokenBefore.includes(`sk_config_base_${scope}`))values[`sk_config_base_${scope}`]='{}';
  if(brokenBefore.includes(`sk_deleted_ids_${scope}`))values[`sk_deleted_ids_${scope}`]='[]';
  for(const key of Object.keys(values))if(!(key in before))before[key]=localStorage.getItem(key);
  const journalId=await preserveRecoverySnapshot(before,'before-backup-import',owner);
  if(scope!==syncScope()||owner!==await ownerId())throw new Error('账号已切换，恢复已取消');
  localStorage.setItem('sk_import_in_progress',JSON.stringify({id:journalId,owner}));committing=true;
  for(const [key,value] of Object.entries(values))localStorage.setItem(key,value);
  damagedStorageKeys();
  if(damagedStorageKeys().length)throw new Error('仍有其他异常数据，原始内容已保留，请导出异常数据检查');
  localStorage.removeItem('sk_import_in_progress');
 }catch(error){
  if(committing){
   let rolledBack=true;
   for(const [key,value] of Object.entries(before)){
    try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}catch{rolledBack=false;}
   }
   if(rolledBack)localStorage.removeItem('sk_import_in_progress');
  }
  await Promise.all(created.map(key=>removeCachedImage(key).catch(()=>{})));
  throw error;
 }finally{
  if(localStorage.getItem('sk_restore_write_lock')===lock)localStorage.removeItem('sk_restore_write_lock');
  window.dispatchEvent(new Event('storage-integrity-changed'));window.dispatchEvent(new Event('online'));
 }
}

function base64(bytes:Uint8Array){let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);}
export async function saveBackupFile(bytes:Uint8Array,name:string):Promise<boolean>{
 if(Capacitor.isNativePlatform()){
  const path='backup_exports/'+crypto.randomUUID()+'.csybackup';
  const first=bytes.subarray(0,524288);
  const {uri}=await Filesystem.writeFile({path,data:base64(first),directory:Directory.Cache,recursive:true});
  for(let offset=first.length;offset<bytes.length;offset+=524288)await Filesystem.appendFile({path,data:base64(bytes.subarray(offset,offset+524288)),directory:Directory.Cache});
  const result=await NativeDataProtection.saveBackup({path:decodeURIComponent(new URL(uri).pathname),name});
  return !result.cancelled;
 }
 const url=URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>],{type:'application/octet-stream'}));
 const anchor=document.createElement('a');anchor.href=url;anchor.download=name;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),30000);return true;
}
export async function exportDamagedData(password:string):Promise<Uint8Array>{
 const values=Object.fromEntries(damagedStorageKeys().map(key=>[key,localStorage.getItem(key)]));
 if(!Object.keys(values).length)throw new Error('没有检测到异常数据');
 await preserveRecoverySnapshot(values,'corrupt-storage-export',await ownerId());
 return encryptBackup(new TextEncoder().encode(JSON.stringify({type:'raw-recovery-data',createdAt:new Date().toISOString(),values})),password);
}
