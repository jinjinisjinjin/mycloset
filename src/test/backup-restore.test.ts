// @vitest-environment node
import 'fake-indexeddb/auto';
import {Blob as NodeBlob} from 'node:buffer';
import {webcrypto} from 'node:crypto';
import {beforeEach,expect,it,vi} from 'vitest';
vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>false},registerPlugin:()=>({})}));
vi.mock('@/lib/supabase',()=>({AUTH_STORAGE_KEY:'sb-fixture-auth-token',sb:{auth:{getSession:async()=>({data:{session:{user:{id:'account-a'}}}})}}}));
import {saveSettings,saveWardrobe,loadWardrobe,loadOutfits,loadFavorites,loadCustomCategories} from '@/lib/store';
import {damagedStorageKeys,resetStorageIntegrityMemory} from '@/lib/storageIntegrity';
import {clearAllImageCache,getCachedBlob} from '@/lib/imageCache';
import {restoreFullBackup} from '@/lib/dataBackup';
import {packBackup,unpackBackup,digest,backupDataSchema} from '@/lib/backupFormat';
import {clearRecoverySnapshots,listRecoverySnapshots,preserveRecoverySnapshot,recoverInterruptedImport,restoreRecoverySnapshot} from '@/lib/recoveryJournal';
class MemoryStorage {
 private values=new Map<string,string>();
 get length(){return this.values.size;}
 key(index:number){return [...this.values.keys()][index]??null;}
 getItem(key:string){return this.values.get(key)??null;}
 setItem(key:string,value:string){this.values.set(key,String(value));}
 removeItem(key:string){this.values.delete(key);}
 clear(){this.values.clear();}
}
Object.defineProperty(globalThis,'Storage',{value:MemoryStorage,configurable:true});
Object.defineProperty(globalThis,'localStorage',{value:new MemoryStorage(),configurable:true});
Object.defineProperty(globalThis,'window',{value:new EventTarget(),configurable:true});
const item=(id:string,name=id)=>({id,name,category:'上衣',tags:[],imageUrl:'',price:0,tempRange:[10,25] as [number,number],addedAt:'2026-12-02'});
beforeEach(async()=>{
 Object.defineProperty(globalThis,'Blob',{value:NodeBlob,configurable:true});Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});
 localStorage.clear();resetStorageIntegrityMemory();saveSettings({activeProfileId:'account-a',priceVisible:true});await clearAllImageCache();await clearRecoverySnapshots();vi.restoreAllMocks();
});
async function fixture(owner='account-a'){
 const blob=new Blob([new Uint8Array([1,2,3,4])],{type:'image/png'});const hash=await digest(new Uint8Array(await blob.arrayBuffer()));const garment={...item('restored'),'imageUrl':'asset://'+hash};
 const data=backupDataSchema.parse({wardrobe:[garment],outfits:[{date:'2026-12-01',items:[garment]}],favorites:[{date:'2026-12-01',items:[garment],favoritedAt:'2026-12-01T01:00:00Z',thumbnail:''}],profile:{name:'test'},configuration:{categories:['backup-category'],materials:[],scenes:[],styles:[],deletedCategories:[]}});
 return unpackBackup(await packBackup(data,owner,new Map([[hash,blob]])));
}
it('restores missing records and original images while keeping newer local edits and settings',async()=>{
 saveWardrobe([item('new-local')]);localStorage.setItem('sk_custom_categories_account-a','["local-category"]');const backup=await fixture();await restoreFullBackup(backup);
 expect(loadWardrobe().map(v=>v.id)).toEqual(['restored','new-local']);expect(loadOutfits()).toHaveLength(1);expect(loadFavorites()).toHaveLength(1);expect(loadCustomCategories()).toEqual(['backup-category','local-category']);
 const blob=await getCachedBlob(loadWardrobe()[0].imageUrl.slice(8));expect(new Uint8Array(await blob!.arrayBuffer())).toEqual(new Uint8Array([1,2,3,4]));
 expect(JSON.parse(localStorage.getItem('sk_pending_wardrobe_account-a')!)).toHaveLength(2);expect(await listRecoverySnapshots('account-a')).toHaveLength(1);
});
it('rejects another account backup before writing any data',async()=>{
 saveWardrobe([item('original')]);await expect(restoreFullBackup(await fixture('another-account'))).rejects.toThrow(/其他账号/);expect(loadWardrobe()[0].id).toBe('original');expect(await listRecoverySnapshots('account-a')).toHaveLength(0);
});
it('rolls back every business key when a mid-import write runs out of storage',async()=>{
 saveWardrobe([item('original')]);const before=localStorage.getItem('sk_wardrobe_account-a');const original=Storage.prototype.setItem;let failed=false;
 vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(key,value){if(key==='sk_favorites_account-a'&&!failed){failed=true;throw new DOMException('quota','QuotaExceededError');}original.call(this,key,value);});
 await expect(restoreFullBackup(await fixture())).rejects.toThrow();expect(localStorage.getItem('sk_wardrobe_account-a')).toBe(before);expect(localStorage.getItem('sk_import_in_progress')).toBeNull();expect(loadOutfits()).toEqual([]);expect(await listRecoverySnapshots('account-a')).toHaveLength(1);
});
it('keeps corrupt originals in a recovery record before replacing them from a validated backup',async()=>{
 localStorage.setItem('sk_wardrobe_account-a','corrupt-original');expect(loadWardrobe()).toEqual([]);await restoreFullBackup(await fixture());expect(loadWardrobe()[0].id).toBe('restored');expect(damagedStorageKeys()).toEqual([]);
 const [point]=await listRecoverySnapshots('account-a');await restoreRecoverySnapshot(point.id,'account-a');expect(localStorage.getItem('sk_wardrobe_account-a')).toBe('corrupt-original');
});
it('recovers a killed import before the application reads partial records',async()=>{
 const before=JSON.stringify([item('before')]);const id=await preserveRecoverySnapshot({'sk_wardrobe_account-a':before},'before-backup-import','account-a');
 localStorage.setItem('sk_import_in_progress',JSON.stringify({id,owner:'account-a'}));localStorage.setItem('sk_wardrobe_account-a','[]');await recoverInterruptedImport();expect(localStorage.getItem('sk_wardrobe_account-a')).toBe(before);expect(localStorage.getItem('sk_import_in_progress')).toBeNull();
});

it('补回恢复点时保留其他设备后来下载的记录，不推断任何云端删除',async()=>{
 const id=await preserveRecoverySnapshot({'sk_wardrobe_account-a':JSON.stringify([item('before')])},'before-backup-import','account-a');
 saveWardrobe([item('before'),item('downloaded-from-another-device')]);await restoreRecoverySnapshot(id,'account-a',true);
 expect(loadWardrobe().map(v=>v.id)).toEqual(['before','downloaded-from-another-device']);expect(JSON.parse(localStorage.getItem('sk_deleted_ids_account-a')||'[]')).toEqual([]);
});
it('在正式写入前中断的准备锁会在启动时释放',async()=>{
 localStorage.setItem('sk_restore_write_lock','interrupted-before-journal');await recoverInterruptedImport();expect(localStorage.getItem('sk_restore_write_lock')).toBeNull();
});
