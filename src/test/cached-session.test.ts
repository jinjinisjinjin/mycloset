import {expect,it} from 'vitest';
import {cachedStandardSession} from '@/lib/cachedSession';
const token=(claims:unknown)=>'header.'+btoa(JSON.stringify(claims))+'.signature';
it('keeps a standard expired access credential for offline display without pretending it authorizes cloud access',()=>{
 const value={access_token:token({sub:'user-a',session_id:'session-a',exp:1}),refresh_token:'opaque-refresh',user:{id:'user-a'}};expect(cachedStandardSession(JSON.stringify(value))).toEqual(value);
});
it('never restores fake legacy refresh credentials, malformed values or a mismatched owner',()=>{
 for(const value of [null,{},[],{access_token:token({sub:'user-a'}),refresh_token:'fake.jwt.token',user:{id:'user-a'}},{access_token:token({sub:'user-b',session_id:'session'}),refresh_token:'opaque',user:{id:'user-a'}}])expect(cachedStandardSession(JSON.stringify(value))).toBeNull();
});
