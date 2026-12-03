// @vitest-environment node
import {expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {isolatedDatabase,seedIdentity} from '../../scripts/ops/database-recovery.mjs';
it('counts actual file bytes once, reports unmeasured files and keeps capacity SQL service-only',async()=>{
 const schema=JSON.parse(readFileSync('supabase/recovery/schema-20261203.json','utf8'));
 const db=await isolatedDatabase(schema);
 try{
  await db.exec(readFileSync('supabase/migrations/20261203020000_capacity_metrics.sql','utf8'));
  const owner=randomUUID();await seedIdentity(db,owner);
  await db.query("INSERT INTO public.clothing_items(id,user_id,image_url,category,sub_category,data) VALUES($1,$2,'fixture','上衣','测试','{}')",[randomUUID(),owner]);
  for(const [name,metadata]of [['a',{size:100}],['b',{size:200}],['unknown',{}]] as const){
   await db.query('INSERT INTO storage.objects(bucket_id,name,owner_id,metadata) VALUES($1,$2,$3,$4)', ['clothing-images',name,owner,JSON.stringify(metadata)]);
  }
  await db.exec('SET ROLE service_role');
  const result=(await db.query('SELECT public.ops_capacity_snapshot() AS value')).rows[0].value;
  expect(result.storageBytes).toBe(300);expect(result.storedFiles).toBe(3);expect(result.unmeasuredFiles).toBe(1);
  expect(result.accounts).toEqual({count:1,maxClothes:1,totalClothes:1,maxImageBytes:300,unassignedClothes:0});
  expect(JSON.stringify(result)).not.toContain(owner);
  for(const role of ['anon','authenticated']){
   await db.exec('RESET ROLE; SET ROLE '+role);
   await expect(db.query('SELECT public.ops_capacity_snapshot()')).rejects.toThrow(/permission denied/);
  }
 }finally{await db.close();}
},20000);
