// @vitest-environment node
import {expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const secret='s'.repeat(40);
async function invoke({authorized=true,privateBucket=true,database=true,method='GET',unmeasuredFiles=0,budget='536870912'}={}){
 let handler:(request:Request)=>Promise<Response>;
 const fetcher=vi.fn(async(url:string)=>{
  if(url.endsWith('/ops_capacity_snapshot'))return new Response(JSON.stringify({schemaVersion:1,databaseBytes:100,storageBytes:200,storedFiles:2,unmeasuredFiles,accounts:{count:2,maxClothes:3,totalClothes:4,maxImageBytes:150,unassignedClothes:1,phone:'19900000000'},owner_id:'private-owner',paths:['private-path']}));
  if(url.includes('/rpc/'))return new Response(JSON.stringify(database?{schemaVersion:1,rowSecurityEnabled:true,sms:{hour:{used:1,limit:10},day:{used:2,limit:30},failedRecent:0,stalledRecent:0,lastOutcome:{status:'sent',at:new Date().toISOString(),phone:'19900000000',secret:'private-token'}}}:null));
  if(url.includes('/auth/'))return new Response(JSON.stringify({name:'GoTrue'}));
  return new Response(JSON.stringify({public:!privateBucket,name:'private bucket payload'}));
 });
 new Function('Deno','fetch',ts.transpile(readFileSync('supabase/functions/ops-health/index.ts','utf8'),{target:ts.ScriptTarget.ES2022}))(
  {serve:(value:typeof handler)=>handler=value,env:{get:(key:string)=>key==='OPS_MONITOR_TOKEN'?secret:key==='SUPABASE_URL'?'https://backend.example':key.endsWith('_BUDGET_BYTES')?budget:'server-key'}},fetcher);
 const response=await handler!(new Request('https://probe.example',{method,headers:authorized?{'x-closet-monitor-key':secret}:{}}));
 return {response,fetcher};
}
it('rejects anonymous monitoring calls before touching any internal service',async()=>{
 const r=await invoke({authorized:false});expect(r.response.status).toBe(401);expect(r.fetcher).not.toHaveBeenCalled();
});
it('rejects unneeded methods and has no arbitrary mail or notification endpoint',async()=>{
 const r=await invoke({method:'POST'});expect(r.response.status).toBe(405);expect(r.fetcher).not.toHaveBeenCalled();
});
it('returns only aggregate counters and health flags, stripping unexpected user fields',async()=>{
 const r=await invoke();expect(r.response.status).toBe(200);const text=await r.response.text();
 expect(text).not.toMatch(/19900000000|private-token|server-key|private bucket payload/);expect(JSON.parse(text).sms.day.used).toBe(2);
});
it('fails visibly for a public image bucket or unavailable database instead of claiming healthy',async()=>{
 expect((await invoke({privateBucket:false})).response.status).toBe(503);
 const r=await invoke({database:false});expect(r.response.status).toBe(503);expect((await r.response.json()).checks.database).toBe(false);
});

it('keeps capacity statistics aggregate-only and refuses to treat unknown file sizes as zero',async()=>{
 const r=await invoke();const body=await r.response.json();expect(body.capacity.storage).toEqual({used:200,budget:536870912});
 expect(body.capacity.accounts).toEqual({count:2,maxClothes:3,totalClothes:4,maxImageBytes:150,unassignedClothes:1});
 expect(JSON.stringify(body)).not.toMatch(/private-owner|private-path|19900000000/);
 expect(body.capacity.egress.status).toBe('not_connected');
 const unknown=await invoke({unmeasuredFiles:1});expect(unknown.response.status).toBe(503);expect((await unknown.response.json()).capacity.storage).toBeNull();
});
it('reports missing capacity budgets without applying an invented provider allowance',async()=>{
 const r=await invoke({budget:''});expect(r.response.status).toBe(503);expect((await r.response.json()).capacity.storage.budget).toBeNull();
});
