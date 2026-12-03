import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import { z } from "zod";
const text=z.string().max(10000), label=z.string().max(200);
const image=z.string().regex(/^(?:asset:\/\/[a-f0-9]{64})?$/);
const clothing=z.object({id:label.min(1),name:label.optional(),category:label,tags:z.array(label).max(200),imageUrl:image,
 transparentUrl:image.optional(),rendered3dUrl:image.optional(),price:z.number().finite(),tempRange:z.tuple([z.number().finite(),z.number().finite()]),addedAt:label,
 subCategory:label.optional(),purchaseLink:z.string().max(2048).refine(s=>!s||/^https?:\/\//.test(s)).optional(),notes:text.optional(),
 size:label.optional(),material:label.optional(),season:label.optional(),color:label.optional(),colorGroup:label.optional(),scene:label.optional(),purchaseDate:label.optional()});
const weather=z.object({temp:z.number().finite(),desc:label,icon:label});
// Historical cloud records use null for absent optional outfit details.
// Preserve those values in the archive instead of rewriting the user's records.
const outfit=z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),items:z.array(clothing).max(100),avatarUrl:image.nullish(),weather:weather.nullish(),style:label.nullish(),season:label.nullish(),scene:label.nullish(),thumbnail:image.optional()});
const favorite=outfit.pick({date:true,items:true,scene:true,season:true,thumbnail:true}).extend({favoritedAt:label.min(1)});
const profile=z.object({name:label,bio:text.optional(),avatarUrl:image.optional(),gender:z.enum(['male','female']).optional(),height:z.number().finite().optional(),weight:z.number().finite().optional(),bodyType:label.optional(),shoulder:z.number().finite().optional(),bust:z.number().finite().optional(),waist:z.number().finite().optional(),hip:z.number().finite().optional(),styleTags:z.array(label).optional(),customStyleTags:z.array(label).optional(),customScenes:z.array(label).optional(),photoUrl:image.optional(),digitalAvatarUrl:image.optional()});
const list=z.array(label).max(200);
const post=z.object({id:label,profileId:label,profileName:label,avatarUrl:image.optional(),items:z.array(clothing).max(100),weather:weather.optional(),style:label.optional(),description:text.optional(),imageUrl:image.optional(),imageUrls:z.array(image).max(9).optional(),createdAt:label});
export const backupDataSchema=z.object({wardrobe:z.array(clothing).max(10000),outfits:z.array(outfit).max(30000),favorites:z.array(favorite).max(30000),profile,posts:z.array(post).max(30000).default([]),preferences:z.object({priceVisible:z.boolean(),theme:z.enum(["white","warm","purple","blue","red"])}).optional(),configuration:z.object({categories:list,materials:list,scenes:list,styles:list,deletedCategories:list})});
export type BackupData=z.infer<typeof backupDataSchema>;
const manifestSchema=z.object({format:z.literal("chuan-shen-me-ya"),version:z.literal(1),createdAt:label,owner:z.string().max(100),dataHash:z.string().regex(/^[a-f0-9]{64}$/),images:z.array(z.object({id:z.string().regex(/^[a-f0-9]{64}$/),mime:z.enum(["image/png","image/jpeg","image/webp","image/gif"])})).max(30000)});
export type DecodedBackup={manifest:z.infer<typeof manifestSchema>;data:BackupData;images:Map<string,Blob>};
const MAX_BYTES=200*1024*1024;
export async function digest(bytes:Uint8Array):Promise<string>{return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes as Uint8Array<ArrayBuffer>)),b=>b.toString(16).padStart(2,"0")).join("");}
export async function packBackup(data:BackupData,owner:string,images:Map<string,Blob>):Promise<Uint8Array>{
 const validated=backupDataSchema.safeParse(data);
 if(!validated.success)throw new Error('部分记录格式暂不支持备份，本机数据已保留。请通过帮助与反馈导出排查信息');
 const bytes=strToU8(JSON.stringify(validated.data));
 const files:Record<string,Uint8Array>={"data.json":bytes}; const descriptors=[]; let size=bytes.byteLength;
 for(const [id,blob] of images){
  if(!["image/png","image/jpeg","image/webp","image/gif"].includes(blob.type))throw new Error("备份中有不支持的图片格式");
  const value=new Uint8Array(await blob.arrayBuffer()); size+=value.byteLength;
  if(size>MAX_BYTES)throw new Error("备份超过200MB，请分批整理图片后再导出");
  if(await digest(value)!==id)throw new Error("备份图片校验失败");
  files["images/"+id]=value;descriptors.push({id,mime:blob.type});
 }
 files["manifest.json"]=strToU8(JSON.stringify({format:"chuan-shen-me-ya",version:1,createdAt:new Date().toISOString(),owner,dataHash:await digest(bytes),images:descriptors}));
 return zipSync(files,{level:0});
}
export async function unpackBackup(bytes:Uint8Array):Promise<DecodedBackup>{
 if(bytes.byteLength>MAX_BYTES+1024*1024)throw new Error("备份文件过大");
 let total=0;
 const files=unzipSync(bytes,{filter:f=>{
  if(!/^(?:data\.json|manifest\.json|images\/[a-f0-9]{64})$/.test(f.name))throw new Error("备份文件包含未知内容");
  total+=f.originalSize;
  if(total>MAX_BYTES)throw new Error("解压内容超过安全大小");
  return true;
 }});
 let manifest:z.infer<typeof manifestSchema>;
 try{manifest=manifestSchema.parse(JSON.parse(strFromU8(files['manifest.json']||new Uint8Array())));}
 catch{throw new Error('备份文件信息不完整或格式不支持，请重新选择衣橱备份');}
 if(!files['data.json']||await digest(files['data.json'])!==manifest.dataHash)throw new Error("备份记录校验失败，文件可能不完整");
 let data:BackupData;
 try{data=backupDataSchema.parse(JSON.parse(strFromU8(files['data.json'])));}
 catch{throw new Error('备份记录格式不正确，请选择完整的衣橱备份');}
 const images=new Map<string,Blob>();
 for(const entry of manifest.images){
  const imageBytes=files['images/'+entry.id];
  if(!imageBytes||await digest(imageBytes)!==entry.id||images.has(entry.id))throw new Error("备份图片缺失或校验失败");
  images.set(entry.id,new Blob([imageBytes as Uint8Array<ArrayBuffer>],{type:entry.mime}));
 }
 if(Object.keys(files).length!==images.size+2)throw new Error("备份文件清单不一致");
 function refs(v:unknown):void {
  if(typeof v==='string'&&v.startsWith('asset://')&&!images.has(v.slice(8)))throw new Error("备份图片引用不完整");
  if(Array.isArray(v))v.forEach(refs);else if(v&&typeof v==='object')Object.values(v).forEach(refs);
 }
 refs(data); return {manifest,data,images};
}
const magic=strToU8('CSYB1');
async function backupKey(password:string,salt:Uint8Array){
 const seed=await crypto.subtle.importKey('raw',strToU8(password),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:salt as Uint8Array<ArrayBuffer>,iterations:210000},seed,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function encryptBackup(bytes:Uint8Array,password:string):Promise<Uint8Array>{
 if(password.length<8||password.length>128)throw new Error('备份密码需为8至128位');
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:magic},await backupKey(password,salt),bytes as Uint8Array<ArrayBuffer>));
 const result=new Uint8Array(33+encrypted.length);result.set(magic);result.set(salt,5);result.set(iv,21);result.set(encrypted,33);return result;
}
export async function decryptBackup(bytes:Uint8Array,password:string):Promise<Uint8Array>{
 if(bytes.length<49||strFromU8(bytes.slice(0,5))!=='CSYB1'||bytes.length>MAX_BYTES+2*1024*1024)throw new Error('不是有效的加密衣橱备份');
 if(password.length<8||password.length>128)throw new Error('请输入正确的备份密码');
 try {
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(21,33),additionalData:magic},await backupKey(password,bytes.slice(5,21)),bytes.slice(33) as Uint8Array<ArrayBuffer>));
 }catch{throw new Error('备份密码错误，或文件已损坏');}
}
