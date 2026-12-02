import {beforeEach,expect,it,vi} from 'vitest';
const backend=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/lib/accountSession',()=>({accountSession:async()=>({user:{id:'account-a'}})}));
vi.mock('@/lib/supabase',()=>({sb:{rpc:backend.rpc,auth:{getSession:async()=>({data:{session:{user:{id:'account-a'}}}})}}}));
import {syncConfiguration,configurationPending} from '@/lib/configurationSync';
import {saveSettings,saveCustomCategories,loadCustomCategories} from '@/lib/store';
beforeEach(()=>{localStorage.clear();vi.clearAllMocks();saveSettings({activeProfileId:'account-a',priceVisible:true});});
it('merges initial local settings and saves a complete remote baseline',async()=>{
 saveCustomCategories(['local']);backend.rpc.mockResolvedValue({data:{categories:['local','remote']},error:null});await syncConfiguration();expect(loadCustomCategories()).toEqual(['local','remote']);expect(configurationPending()).toBe(false);expect(backend.rpc).toHaveBeenCalledWith('merge_account_configuration',expect.objectContaining({changes:{categories:{value:['local'],base:[]}}}));
});
it('preserves edits made while the remote response is in flight',async()=>{
 saveCustomCategories(['original']);let finish!:(v:unknown)=>void;backend.rpc.mockImplementation(()=>new Promise(resolve=>finish=resolve));const pending=syncConfiguration();await vi.waitFor(()=>expect(backend.rpc).toHaveBeenCalledOnce());saveCustomCategories(['edited']);finish({data:{categories:['original','other-device']},error:null});await pending;expect(loadCustomCategories()).toEqual(['other-device','edited']);expect(configurationPending()).toBe(true);
});
it('leaves both local settings and baseline untouched when the network fails',async()=>{
 saveCustomCategories(['pending']);backend.rpc.mockResolvedValue({data:null,error:{message:'private gateway failure'}});await expect(syncConfiguration()).rejects.toThrow(/本机设置已保留/);expect(loadCustomCategories()).toEqual(['pending']);expect(configurationPending()).toBe(true);
});
