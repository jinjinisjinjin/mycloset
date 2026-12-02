// @vitest-environment node
import 'fake-indexeddb/auto';
import {beforeEach,expect,it,vi} from 'vitest';
import {webcrypto} from 'node:crypto';
import type {FavoriteRecord} from '@/lib/store';
const remote=vi.hoisted(()=>({rpc:vi.fn(),upload:vi.fn()}));
vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>false},registerPlugin:()=>({})}));
vi.mock('@/lib/supabase',()=>({TABLES:{FAVORITES:'favorites',OUTFITS:'outfits'},sb:{auth:{getSession:async()=>({data:{session:{user:{id:'account-a'}}}})},rpc:remote.rpc,storage:{from:()=>({upload:remote.upload,getPublicUrl:(path:string)=>({data:{publicUrl:import.meta.env.VITE_SUPABASE_URL+'/storage/v1/object/public/clothing-images/'+path}})})}}}));
import {saveSettings,saveWardrobe,loadFavorites} from '@/lib/store';
import {saveFavorites,hasPendingRecords} from '@/lib/storage';
import {cacheImage,clearAllImageCache,getCachedBlob} from '@/lib/imageCache';
import {resetStorageIntegrityMemory} from '@/lib/storageIntegrity';
class MemoryStorage{private values=new Map<string,string>();get length(){return this.values.size;}key(i:number){return [...this.values.keys()][i]??null;}getItem(k:string){return this.values.get(k)??null;}setItem(k:string,v:string){this.values.set(k,String(v));}removeItem(k:string){this.values.delete(k);}clear(){this.values.clear();}}
Object.defineProperty(globalThis,'localStorage',{value:new MemoryStorage(),configurable:true});Object.defineProperty(globalThis,'window',{value:new EventTarget(),configurable:true});Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});
beforeEach(async()=>{localStorage.clear();resetStorageIntegrityMemory();vi.stubGlobal('navigator',{onLine:true});vi.clearAllMocks();saveSettings({activeProfileId:'account-a',priceVisible:true});saveWardrobe([]);await clearAllImageCache();remote.rpc.mockImplementation(async name=>name==='is_current_session_active'?{data:true,error:null}:{error:null});remote.upload.mockResolvedValue({error:null});await cacheImage('local_history_original',new Blob([new Uint8Array([137,80,78,71,1,2,3])],{type:'image/png'}));});
function history():FavoriteRecord{return {date:'2026-12-02',favoritedAt:'2026-12-02T00:00:00Z',thumbnail:'local://local_history_original',items:[{id:'removed-from-wardrobe',category:'上衣',tags:[],imageUrl:'local://local_history_original',price:0,tempRange:[10,20],addedAt:'2026-12-02'}]};}
it('uploads every local history image even when its garment is no longer in the wardrobe',async()=>{
 await saveFavorites([history()]);expect(remote.upload).toHaveBeenCalledOnce();const rpc=remote.rpc.mock.calls.find(args=>args[0]==='save_account_records');expect(JSON.stringify(rpc![1].records)).not.toContain('local://');expect(loadFavorites()[0].items[0].imageUrl).toMatch(/^https:/);expect(hasPendingRecords('favorites')).toBe(false);expect(await getCachedBlob('local_history_original')).not.toBeNull();
});
it('keeps history and sole original images pending if upload fails instead of syncing device-only URLs',async()=>{
 remote.upload.mockResolvedValue({error:{message:'fixture network failure'}});await expect(saveFavorites([history()])).rejects.toThrow(/本机记录已保留/);expect(remote.rpc.mock.calls.some(args=>args[0]==='save_account_records')).toBe(false);expect(loadFavorites()[0].items[0].imageUrl).toBe('local://local_history_original');expect(hasPendingRecords('favorites')).toBe(true);expect(await getCachedBlob('local_history_original')).not.toBeNull();
});
