// @vitest-environment node
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type {Session} from '@supabase/supabase-js';
const data=vi.hoisted(()=>new Map<string,string>());
vi.mock('@/lib/sessionStorage',()=>({getSessionItem:async(k:string)=>data.get(k)??null,setSessionItem:async(k:string,v:string)=>{data.set(k,v);},removeSessionItem:async(k:string)=>{data.delete(k);}}));
import {queueSessionRevocation,flushPendingRevocations} from '@/lib/sessionRevocation';
const fixture=(id:string)=>({access_token:'access-'+id,refresh_token:'refresh-'+id} as Session);
beforeEach(()=>{data.clear();vi.stubGlobal('navigator',{onLine:true});});
afterEach(()=>{vi.unstubAllGlobals();});
it('queues offline logout and revokes it when connectivity returns',async()=>{
 vi.stubGlobal('navigator',{onLine:false});const fetch=vi.fn();vi.stubGlobal('fetch',fetch);expect(await queueSessionRevocation(fixture('a'))).toBe(false);expect(fetch).not.toHaveBeenCalled();expect(data.size).toBe(1);
 vi.stubGlobal('navigator',{onLine:true});fetch.mockResolvedValue(new Response(null,{status:204}));expect(await flushPendingRevocations()).toBe(true);expect(data.size).toBe(0);expect(fetch.mock.calls[0][0]).toContain('logout?scope=local');
});
it('refreshes an expired access credential solely to revoke its original session',async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(new Response('{}',{status:401})).mockResolvedValueOnce(new Response(JSON.stringify({access_token:'fresh-access',refresh_token:'fresh-refresh'}),{status:200})).mockResolvedValueOnce(new Response(null,{status:204}));vi.stubGlobal('fetch',fetch);
 expect(await queueSessionRevocation(fixture('a'))).toBe(true);expect(fetch.mock.calls[1][0]).toContain('grant_type=refresh_token');expect(fetch.mock.calls[2][1].headers.Authorization).toBe('Bearer fresh-access');expect(data.size).toBe(0);
});
it('keeps network failures pending and clears already revoked refresh credentials',async()=>{
 const fetch=vi.fn().mockRejectedValueOnce(new Error('offline'));vi.stubGlobal('fetch',fetch);expect(await queueSessionRevocation(fixture('a'))).toBe(false);expect(data.size).toBe(1);
 fetch.mockResolvedValueOnce(new Response('{}',{status:401})).mockResolvedValueOnce(new Response('{}',{status:400}));expect(await flushPendingRevocations()).toBe(true);expect(data.size).toBe(0);
});
it('does not lose distinct device revocations queued concurrently',async()=>{
 vi.stubGlobal('navigator',{onLine:false});await Promise.all([queueSessionRevocation(fixture('a')),queueSessionRevocation(fixture('b'))]);const entries=JSON.parse([...data.values()][0]);expect(entries).toHaveLength(2);expect(new Set(entries.map((x:{refresh_token:string})=>x.refresh_token)).size).toBe(2);
});
