import { PGlite } from '@electric-sql/pglite';
import { createHash,randomBytes,createCipheriv,createDecipheriv,scryptSync } from 'node:crypto';

export const BUSINESS_TABLES=['profiles','clothing_items','outfits','favorites','account_configuration'];
const quote=value=>'"'+String(value).replaceAll('"','""')+'"';
const sqlString=value=>"'"+String(value).replaceAll("'","''")+"'";
export const sha256=value=>createHash('sha256').update(value).digest('hex');

/** A disposable PostgreSQL engine only; never accepts a production connection. */
export async function isolatedDatabase(schema){
  const db=new PGlite();
  await db.exec(`
    CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA recovery_test;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,phone text,banned_until timestamptz,confirmation_token text DEFAULT '',confirmation_sent_at timestamptz);
    CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id),created_at timestamptz DEFAULT now(),not_after timestamptz);
    CREATE TABLE auth.one_time_tokens(id uuid PRIMARY KEY,user_id uuid,token_type text,token_hash text,relates_to text,created_at timestamptz,updated_at timestamptz,expires_at timestamptz);
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}') $$;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(auth.jwt()->>'sub','')::uuid $$;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,public boolean NOT NULL DEFAULT false);
    CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,bucket_id text,name text,owner_id text,metadata jsonb,UNIQUE(bucket_id,name));
    CREATE TABLE recovery_test.assets(name text PRIMARY KEY,content bytea NOT NULL);
    INSERT INTO storage.buckets VALUES('clothing-images',false);
    GRANT USAGE ON SCHEMA public,auth,storage TO anon,authenticated,service_role;
  `);
  for(const entry of schema.enums||[])await db.exec(`CREATE TYPE public.${quote(entry.name)} AS ENUM (${entry.values.map(sqlString).join(',')})`);
  for(const table of schema.tables){
    if(![...BUSINESS_TABLES,'sms_dispatches','auth_request_limits'].includes(table.name))throw new Error('Unsupported table');
    const columns=table.columns.map(column=>`${quote(column.name)} ${column.type}${column.default?' DEFAULT '+column.default:''}${column.notNull?' NOT NULL':''}`);
    await db.exec(`CREATE TABLE public.${quote(table.name)} (${columns.join(',')})`);
  }
  for(const table of schema.tables)for(const constraint of table.constraints)await db.exec(`ALTER TABLE public.${quote(table.name)} ADD CONSTRAINT ${quote(constraint.name)} ${constraint.definition}`);
  const order=['is_account_session_active','is_current_session_active','current_account_profile_ids'];
  const functions=[...schema.functions].sort((a,b)=>(order.indexOf(a.name)<0?100:order.indexOf(a.name))-(order.indexOf(b.name)<0?100:order.indexOf(b.name)));
  for(const fn of functions)await db.exec(fn.definition);
  for(const fn of functions){
    const identity=fn.identity.startsWith('public.')?fn.identity:'public.'+fn.identity;
    await db.exec(`REVOKE ALL ON FUNCTION ${identity} FROM PUBLIC,anon,authenticated,service_role`);
    for(const role of ['anon','authenticated','service_role'])if(fn.privileges[role])await db.exec(`GRANT EXECUTE ON FUNCTION ${identity} TO ${role}`);
  }
  for(const table of schema.tables){
    if(table.rls)await db.exec(`ALTER TABLE public.${quote(table.name)} ENABLE ROW LEVEL SECURITY`);
    for(const policy of table.policies){
      const roles=policy.roles.map(role=>role==='public'?'PUBLIC':quote(role));
      await db.exec(`CREATE POLICY ${quote(policy.name)} ON public.${quote(table.name)} FOR ${policy.command} TO ${roles.join(',')}${policy.using?' USING ('+policy.using+')':''}${policy.check?' WITH CHECK ('+policy.check+')':''}`);
    }
    for(const [role,privileges]of Object.entries(table.privileges))for(const [permission,allowed]of Object.entries(privileges))if(allowed)await db.exec(`GRANT ${permission} ON public.${quote(table.name)} TO ${quote(role)}`);
  }
  await db.exec(`ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE POLICY own_media ON storage.objects FOR ALL TO authenticated USING(public.can_access_clothing_image(name,owner_id)) WITH CHECK(owner_id=auth.uid()::text);
    GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated;
    GRANT ALL ON ALL TABLES IN SCHEMA public,auth,storage,recovery_test TO service_role;`);
  return db;
}

export async function seedIdentity(db,id,phone=''){
  await db.query('INSERT INTO auth.users(id,phone) VALUES($1,$2) ON CONFLICT(id) DO NOTHING',[id,phone]);
  const sessionId=(await db.query('INSERT INTO auth.sessions(id,user_id) VALUES(gen_random_uuid(),$1) RETURNING id',[id])).rows[0].id;
  return {id,phone,sessionId};
}
export async function asAccount(db,identity){
  await db.exec('RESET ROLE');
  await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:identity.id,session_id:identity.sessionId})]);
  await db.exec('SET ROLE authenticated');
}
async function aliases(db,owner){
  const user=(await db.query('SELECT id,phone FROM auth.users WHERE id=$1',[owner])).rows[0];
  if(!user)throw new Error('Target identity is required');
  const phone=(user.phone||'').replace(/^\+/,'');
  return [owner,...(phone?[phone,'+'+phone,phone.slice(-11)]:[])];
}
export async function captureAccount(db,owner){
  await db.exec('RESET ROLE');const profileIds=await aliases(db,owner),tables={};
  for(const table of BUSINESS_TABLES){
    const result=await db.query(`SELECT to_jsonb(t) AS row FROM public.${quote(table)} t WHERE user_id::text=ANY($1::text[])`,[table==='profiles'?profileIds:[owner]]);
    tables[table]=result.rows.map(result=>result.row);
  }
  const assets=(await db.query("SELECT o.name,o.owner_id,a.content FROM storage.objects o JOIN recovery_test.assets a ON a.name=o.name WHERE o.owner_id=$1",[owner])).rows.map(row=>{
    const content=Buffer.from(row.content);return {name:row.name,owner:owner,type:'image/png',sha256:sha256(content),base64:content.toString('base64')};
  });
  const identity=(await db.query('SELECT id,phone FROM auth.users WHERE id=$1',[owner])).rows[0];
  return {version:1,owner,identity:{id:owner,phone:identity?.phone||''},tables,assets};
}
export function encryptSnapshot(snapshot,password){
  if(password.length<16)throw new Error('Backup password too short');
  const salt=randomBytes(16),iv=randomBytes(12),key=scryptSync(password,salt,32),cipher=createCipheriv('aes-256-gcm',key,iv);
  const encrypted=Buffer.concat([cipher.update(JSON.stringify(snapshot),'utf8'),cipher.final()]);
  return Buffer.concat([Buffer.from('CSYDB1'),salt,iv,cipher.getAuthTag(),encrypted]);
}
export function decryptSnapshot(bytes,password){
  const b=Buffer.from(bytes);if(b.length<50||b.subarray(0,6).toString()!=='CSYDB1')throw new Error('Invalid database backup');
  const key=scryptSync(password,b.subarray(6,22),32),decipher=createDecipheriv('aes-256-gcm',key,b.subarray(22,34));decipher.setAuthTag(b.subarray(34,50));
  return JSON.parse(Buffer.concat([decipher.update(b.subarray(50)),decipher.final()]).toString());
}
export async function restoreAccount(db,snapshot,expectedOwner){
  if(snapshot.version!==1||snapshot.owner!==expectedOwner)throw new Error('Backup owner mismatch');
  await db.exec('RESET ROLE');const allowedProfiles=await aliases(db,expectedOwner);
  for(const table of BUSINESS_TABLES){
    if(!Array.isArray(snapshot.tables?.[table]))throw new Error('Incomplete backup tables');
    for(const row of snapshot.tables[table])if(!(table==='profiles'?allowedProfiles:[expectedOwner]).includes(String(row.user_id)))throw new Error('Cross-account record rejected');
  }
  if(!Array.isArray(snapshot.assets))throw new Error('Incomplete backup assets');
  for(const asset of snapshot.assets){
    if(asset.owner!==expectedOwner||!asset.name.startsWith(expectedOwner+'/')||asset.name.includes('..')||sha256(Buffer.from(asset.base64,'base64'))!==asset.sha256)throw new Error('Backup image verification failed');
  }
  await db.transaction(async tx=>{
    for(const table of BUSINESS_TABLES)for(const row of snapshot.tables[table]){
      const columns=Object.keys(row),params=columns.map((_,index)=>'$'+(index+1));
      const values=columns.map(key=>row[key]&&typeof row[key]==='object'&&!Array.isArray(row[key])?JSON.stringify(row[key]):row[key]);
      // jsonb arrays need explicit JSON encoding; PostgreSQL text arrays stay arrays.
      for(const [index,key]of columns.entries())if(['items','data','lists','weather'].includes(key)&&row[key]!==null)values[index]=JSON.stringify(row[key]);
      await tx.query(`INSERT INTO public.${quote(table)} (${columns.map(quote).join(',')}) VALUES(${params.join(',')})`,values);
    }
    for(const asset of snapshot.assets){
      await tx.query("INSERT INTO storage.objects(bucket_id,name,owner_id,metadata) VALUES('clothing-images',$1,$2,$3)",[asset.name,expectedOwner,JSON.stringify({sha256:asset.sha256})]);
      await tx.query('INSERT INTO recovery_test.assets(name,content) VALUES($1,$2)',[asset.name,Buffer.from(asset.base64,'base64')]);
    }
  });
}

export function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
  return value;
}
export function snapshotFingerprint(snapshot){
  const tables=Object.fromEntries(BUSINESS_TABLES.map(name=>[name,(snapshot.tables[name]||[]).map(canonical).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]));
  const assets=[...snapshot.assets].sort((a,b)=>a.name.localeCompare(b.name));
  return sha256(JSON.stringify(canonical({...snapshot,tables,assets})));
}
