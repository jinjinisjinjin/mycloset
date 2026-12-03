import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { randomUUID,randomBytes } from 'node:crypto';
import path from 'node:path';
import { isolatedDatabase,seedIdentity,asAccount,captureAccount,restoreAccount,encryptSnapshot,decryptSnapshot,snapshotFingerprint,BUSINESS_TABLES,sha256 } from './database-recovery.mjs';

function requireTrue(value,label){if(!value)throw new Error(label);}
const option=name=>process.argv.find(value=>value.startsWith(name+'='))?.slice(name.length+1);
const schema=JSON.parse(await readFile(option('--schema')||new URL('../../supabase/recovery/schema-20261203.json',import.meta.url),'utf8'));
const output=path.resolve(option('--output')||'.ops-state/recovery');await mkdir(output,{recursive:true});
const started=performance.now();const checks=[];
let snapshot;
if(option('--data'))snapshot=JSON.parse(await readFile(option('--data'),'utf8'));
else {
  const owner=randomUUID(),garment=randomUUID();const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=','base64');
  const file=owner+'/fixture.png',url='https://fixture.invalid/storage/v1/object/public/clothing-images/'+file;
  const item={id:garment,name:'合成恢复演练',category:'上衣',tags:['合成'],imageUrl:url,price:123.45,tempRange:[0,30],addedAt:'2026-12-03T00:00:00.000Z'};
  snapshot={version:1,owner,identity:{id:owner,phone:'8618800000011'},tables:{
    profiles:[{id:randomUUID(),user_id:'8618800000011',name:'合成演练',style_tags:['通勤'],custom_style_tags:['恢复风格'],custom_scenes:['恢复场景']}],
    clothing_items:[{id:garment,user_id:owner,image_url:url,category:'上衣',sub_category:'自定义分类',data:item,price:123.45}],
    outfits:[{user_id:owner,date:'2026-12-03',items:[item],scene:'恢复场景'}],
    favorites:[0,1].map(n=>({user_id:owner,date:'2026-12-03',items:[item],favoritedAt:'2026-12-03T00:00:0'+n+'.000Z',thumbnail:url})),
    account_configuration:[{user_id:owner,lists:{categories:['恢复分类'],materials:['恢复材质']}}],
  },assets:[{name:file,owner,type:'image/png',base64:image.toString('base64'),sha256:sha256(image)}]};
}
let db=await isolatedDatabase(schema);
let identity=await seedIdentity(db,snapshot.owner,snapshot.identity?.phone||'');
await restoreAccount(db,snapshot,snapshot.owner);
// Database defaults become part of the complete logical snapshot.
snapshot=await captureAccount(db,snapshot.owner);
const password=randomBytes(32).toString('base64url'),archive=encryptSnapshot(snapshot,password);
await writeFile(path.join(output,'fixture-backup.csydb'),archive,{mode:0o600});
await writeFile(path.join(output,'fixture-backup-key.json'),JSON.stringify({password}),{mode:0o600});
const decoded=decryptSnapshot(archive,password);
requireTrue(snapshotFingerprint(decoded)===snapshotFingerprint(snapshot),'Encrypted backup mismatch');
let rejected=false;try{decryptSnapshot(archive,'wrong-password');}catch{rejected=true;}requireTrue(rejected,'Wrong backup password accepted');
const tampered=Buffer.from(archive);tampered[tampered.length-1]^=1;rejected=false;try{decryptSnapshot(tampered,password);}catch{rejected=true;}requireTrue(rejected,'Tampered archive accepted');
checks.push('encrypted_archive_and_tamper_checks');
await db.close();db=await isolatedDatabase(schema);identity=await seedIdentity(db,snapshot.owner,snapshot.identity?.phone||'');
await restoreAccount(db,decoded,snapshot.owner);
requireTrue(snapshotFingerprint(await captureAccount(db,snapshot.owner))===snapshotFingerprint(snapshot),'Fresh database recovery mismatch');
checks.push('empty_database_restore_all_five_tables_and_image_bytes');
const other=await seedIdentity(db,randomUUID());
await db.query('INSERT INTO public.profiles(user_id,name) VALUES($1,$2)',[other.id,'另一个账号']);
await asAccount(db,other);
requireTrue((await db.query('SELECT count(*)::integer n FROM public.clothing_items')).rows[0].n===0,'Cross-account clothing leak');
requireTrue((await db.query('SELECT count(*)::integer n FROM storage.objects')).rows[0].n===0,'Cross-account image leak');
checks.push('restored_row_and_media_access_isolation');
await asAccount(db,identity);
const loadStart=performance.now();
await db.query(`WITH generated AS (SELECT gen_random_uuid() id,g FROM generate_series(1,10000)g)
 INSERT INTO public.clothing_items(id,user_id,image_url,category,sub_category,data)
 SELECT id,$1,$2,'上衣','压力演练',jsonb_build_object('id',id::text,'name','合成衣物 '||g,'category','上衣','imageUrl',$2::text,
 'tags',jsonb_build_array('通勤','自定义'),'price',g%1000,'tempRange',jsonb_build_array(0,30),'addedAt','2026-12-03T00:00:00.000Z')
 FROM generated`,[identity.id,snapshot.tables.clothing_items[0].image_url]);
const records=Array.from({length:2000},(_,n)=>({date:new Date(Date.UTC(2020,0,1)+n*86400000).toISOString().slice(0,10),items:[],scene:'合成压力',favoritedAt:new Date(Date.UTC(2020,0,1)+n*1000).toISOString()}));
for(const kind of ['outfits','favorites'])await db.query('SELECT public.save_account_records($1,$2::jsonb,$3::text[],$4::uuid)',[kind,JSON.stringify(records),[],identity.id]);
const loaded=await captureAccount(db,identity.id);const ingestionMs=Math.round(performance.now()-loadStart);
requireTrue(loaded.tables.clothing_items.length>=10000,'Large wardrobe did not save');
const restoreStart=performance.now();const largeArchive=encryptSnapshot(loaded,password);
await db.close();db=await isolatedDatabase(schema);const restored=await seedIdentity(db,identity.id,identity.phone);
await restoreAccount(db,decryptSnapshot(largeArchive,password),identity.id);
const after=await captureAccount(db,identity.id);requireTrue(snapshotFingerprint(after)===snapshotFingerprint(loaded),'Large restore lost record content or array order');
const restoreMs=Math.round(performance.now()-restoreStart);checks.push('10000_clothes_2000_outfits_2000_favorites_round_trip');
const another=await seedIdentity(db,randomUUID());await db.query('INSERT INTO public.profiles(user_id,name) VALUES($1,$2)',[another.id,'保留其他账号']);
await asAccount(db,another);requireTrue((await db.query('SELECT count(*)::integer n FROM public.outfits')).rows[0].n===0,'Large restore cross-account leak');
await db.exec('RESET ROLE');await db.query('DELETE FROM auth.sessions WHERE user_id=$1',[restored.id]);await asAccount(db,restored);
requireTrue((await db.query('SELECT count(*)::integer n FROM public.clothing_items')).rows[0].n===0,'Revoked session retained access');
checks.push('restored_permissions_and_session_revocation');
await db.close();db=await isolatedDatabase(schema);await seedIdentity(db,identity.id,identity.phone);
const preserved=await seedIdentity(db,randomUUID());await db.query('INSERT INTO public.profiles(user_id,name) VALUES($1,$2)',[preserved.id,'必须保留']);
const bad=structuredClone(snapshot);bad.tables.favorites[1].favoritedAt=bad.tables.favorites[0].favoritedAt;
rejected=false;try{await restoreAccount(db,bad,identity.id);}catch{rejected=true;}requireTrue(rejected,'Invalid mid-import constraint accepted');
const rolledBack=await captureAccount(db,identity.id);
for(const table of BUSINESS_TABLES)requireTrue(rolledBack.tables[table].length===0,'Partial rows survived failed restore');
requireTrue((await db.query('SELECT count(*)::integer n FROM public.profiles WHERE user_id=$1',[preserved.id])).rows[0].n===1,'Other account changed during rollback');
checks.push('mid_restore_failure_rolls_back_without_changing_other_account');
rejected=false;try{await restoreAccount(db,snapshot,preserved.id);}catch{rejected=true;}requireTrue(rejected,'Wrong-account restore accepted');checks.push('wrong_owner_rejected');
await db.close();
const report={source:option('--data')?'independent_live_cloud_fixture':'fully_synthetic_fixture',productionSchemaVersion:schema.engineVersion,
  localEngine:'PGlite PostgreSQL (isolated, not the managed Auth or Storage services)',checks,
  restoredCounts:Object.fromEntries(BUSINESS_TABLES.map(table=>[table,after.tables[table].length])),images:after.assets.length,
  timings:{ingestionMs,largeEncryptedRestoreMs:restoreMs,totalMs:Math.round(performance.now()-started)}};
await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
