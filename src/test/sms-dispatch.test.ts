// @vitest-environment node
import {expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import ts from 'typescript';
async function invoke(providerCode='OK',signature=true,reserved=true){
 const source=readFileSync('supabase/functions/sms-auth-hook/index.ts','utf8').replace(/^import .*from "https:[^\n]+\n/gm,'');
 let handler!:(req:Request)=>Promise<Response>;
 const update=vi.fn(async(_value:unknown,_key:string,_id:string)=>({error:null})),rpc=vi.fn(async()=>({data:{ok:reserved,id:'reservation',error:'budget exhausted'},error:null}));
 const provider=vi.fn(async()=>new Response(JSON.stringify({Code:providerCode,Message:'private provider message'})));
 class Webhook{verify(payload:string){if(!signature)throw Error('invalid signature');return JSON.parse(payload);}}
 new Function('Deno','createClient','Webhook','crypto','fetch',ts.transpile(source,{target:ts.ScriptTarget.ES2022}))(
  {serve:(h:typeof handler)=>handler=h,env:{get:()=>btoa('fixture')}},
  ()=>({rpc,from:()=>({update:(v:unknown)=>({eq:(key:string,id:string)=>update(v,key,id)})})}),Webhook,webcrypto,provider);
 const response=await handler(new Request('https://local.test',{method:'POST',body:JSON.stringify({user:{phone:'8618800000001'},sms:{otp:'123456'}})}));
 return {response,provider,rpc,update};
}
it('rejects unsigned SMS hook requests before counters or paid provider',async()=>{
 const r=await invoke('OK',false);expect(r.response.status).toBe(401);expect(r.rpc).not.toHaveBeenCalled();expect(r.provider).not.toHaveBeenCalled();
});
it('requires atomic budget reservation before sending',async()=>{
 const r=await invoke('OK',true,false);expect(r.response.status).toBe(429);expect(r.provider).not.toHaveBeenCalled();
});
it('marks only its own failed dispatch unusable and retains potential charges in budget',async()=>{
 const r=await invoke('isv.TEST_FAILURE');expect(r.response.status).toBe(503);expect(r.update).toHaveBeenCalledWith(expect.objectContaining({status:'failed',expires_at:expect.any(String)}),'id','reservation');
});
it('records acceptance only after the provider succeeds',async()=>{
 const r=await invoke();expect(r.response.status).toBe(200);expect(r.provider).toHaveBeenCalledOnce();expect(r.update).toHaveBeenCalledWith({status:'sent'},'id','reservation');
});
it('does not expose provider billing or request details to users',async()=>{
 const r=await invoke('isv.AMOUNT_NOT_ENOUGH');const b=await r.response.text();expect(b).not.toContain('AMOUNT_NOT_ENOUGH');expect(b).not.toContain('private');expect(b).toContain('密码登录');
 expect(r.update).toHaveBeenCalledWith(expect.objectContaining({failure_code:'billing'}),'id','reservation');
});
