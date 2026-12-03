// @vitest-environment node
import {beforeAll,expect,it} from 'vitest';
import {webcrypto} from 'node:crypto';
import {packBackup,unpackBackup,encryptBackup,decryptBackup,digest,backupDataSchema} from '@/lib/backupFormat';
import {zipSync,strToU8} from 'fflate';
beforeAll(()=>{Object.defineProperty(globalThis,'crypto',{value:webcrypto,configurable:true});});
const empty=()=>backupDataSchema.parse({wardrobe:[],outfits:[],favorites:[],profile:{name:'备份测试'},configuration:{categories:['测试分类'],materials:[],styles:[],scenes:[],deletedCategories:['帽子']}});
it('round-trips full-size saved image bytes and records through an encrypted independent archive',async()=>{
 const blob=new Blob([new Uint8Array([137,80,78,71,1,2,3])],{type:'image/png'});const id=await digest(new Uint8Array(await blob.arrayBuffer()));
 const data=empty();data.wardrobe=[{id:'garment',category:'上衣',tags:['蓝'],imageUrl:'asset://'+id,price:29,tempRange:[10,20],addedAt:'2026-12-02'}];data.outfits=[{date:'2026-12-02',items:data.wardrobe}];data.favorites=[{date:'2026-12-02',favoritedAt:'2026-12-02T00:00:00Z',thumbnail:'',items:data.wardrobe}];
 const bytes=await encryptBackup(await packBackup(data,'test-user',new Map([[id,blob]])),'backup-password');
 expect(new TextDecoder().decode(bytes)).not.toContain('备份测试');const decoded=await unpackBackup(await decryptBackup(bytes,'backup-password'));
 expect(decoded.data).toEqual(data);expect(new Uint8Array(await decoded.images.get(id)!.arrayBuffer())).toEqual(new Uint8Array(await blob.arrayBuffer()));
 await expect(decryptBackup(bytes,'wrong-password')).rejects.toThrow(/密码错误/);
 bytes[bytes.length-1]^=1;await expect(decryptBackup(bytes,'backup-password')).rejects.toThrow(/损坏/);
});
it('strips credentials and unknown metadata rather than copying arbitrary storage entries',()=>{
 const parsed=backupDataSchema.parse({...empty(),access_token:'must-not-export',password:'secret',profile:{name:'user',refresh_token:'must-not-export'}});expect(JSON.stringify(parsed)).not.toMatch(/must-not-export|secret/);
});
it('rejects missing image references, tampered files, invalid shapes and archive traversal',async()=>{
 const data=empty();data.profile.avatarUrl='asset://'+'a'.repeat(64);await expect(unpackBackup(await packBackup(data,'guest',new Map()))).rejects.toThrow(/引用不完整/);
 await expect(unpackBackup(zipSync({'../credentials':strToU8('untrusted')}))).rejects.toThrow(/未知/);
 await expect(unpackBackup(new Uint8Array([1,2,3]))).rejects.toThrow();
});
it('preserves a large record history without truncation',async()=>{
 const data=empty();data.outfits=Array.from({length:3000},(_,i)=>({date:'2026-12-02',items:[],style:String(i)}));const decoded=await unpackBackup(await packBackup(data,'guest',new Map()));expect(decoded.data.outfits).toHaveLength(3000);expect(decoded.data.outfits[2999].style).toBe('2999');
});
it('preserves legacy null outfit and favorite fields without modifying source records',async()=>{
 const data=empty();data.outfits=[{date:'2026-12-03',items:[],avatarUrl:null,weather:null,style:null,season:null,scene:null}];
 data.favorites=[{date:'2026-12-03',items:[],favoritedAt:'2026-12-03T00:00:00Z',scene:null,season:null,thumbnail:''}];
 const before=JSON.stringify(data);const decoded=await unpackBackup(await packBackup(data,'legacy-account',new Map()));
 expect(decoded.data).toEqual(data);expect(JSON.stringify(data)).toBe(before);
});
it('reports unsupported backup records in plain language without exposing validation internals',async()=>{
 const data=empty();data.outfits=[{date:'bad-date',items:[]}];
 await expect(packBackup(data,'guest',new Map())).rejects.toThrow('部分记录格式暂不支持备份');
 const malformed=zipSync({'manifest.json':strToU8('{invalid')});
 await expect(unpackBackup(malformed)).rejects.toThrow('备份文件信息不完整');
});
