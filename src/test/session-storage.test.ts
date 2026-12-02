import {beforeEach,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({secure:new Map<string,string>(),legacy:new Map<string,string>(),remove:vi.fn()}));
vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>true}}));
vi.mock('@capacitor/preferences',()=>({Preferences:{get:async({key}:{key:string})=>({value:state.legacy.get(key)??null}),remove:async({key}:{key:string})=>state.legacy.delete(key)}}));
vi.mock('@/lib/nativeDataProtection',()=>({NativeDataProtection:{getSession:async({key}:{key:string})=>({value:state.secure.get(key)??null}),setSession:async({key,value}:{key:string;value:string})=>state.secure.set(key,value),removeSession:async({key}:{key:string})=>{state.remove(key);state.secure.delete(key);}}}));
import {getSessionItem,setSessionItem,removeSessionItem} from '@/lib/sessionStorage';
beforeEach(()=>{localStorage.clear();state.secure.clear();state.legacy.clear();vi.clearAllMocks();});
it('persists new native sessions without immediately deleting the encrypted value',async()=>{
 await setSessionItem('sdk','session-fixture');expect(await getSessionItem('sdk')).toBe('session-fixture');expect(state.remove).not.toHaveBeenCalled();expect(localStorage.getItem('sdk')).toBeNull();
});
it('migrates old SDK and fallback credentials and removes plaintext copies',async()=>{
 state.legacy.set('sdk','old-session');localStorage.setItem('sdk','old-session');expect(await getSessionItem('sdk')).toBe('old-session');expect(state.legacy.has('sdk')).toBe(false);expect(localStorage.getItem('sdk')).toBeNull();expect(state.secure.get('sdk')).toBe('old-session');
});
it('logout removes encrypted as well as legacy credentials',async()=>{
 await setSessionItem('sdk','session');state.legacy.set('sdk','old');await removeSessionItem('sdk');expect(await getSessionItem('sdk')).toBeNull();
});
