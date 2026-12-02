import { accountSession } from "./accountSession";
import { sb } from "./supabase";
import { syncScope, isCloudSyncEnabled } from "./syncPreference";
import { safeSetItem } from "./storageGuard";
import { readStored, record, stringList, assertStorageHealthy } from "./storageIntegrity";
export const CONFIG_KEYS = {
  categories:"sk_custom_categories_", materials:"sk_custom_materials_", scenes:"sk_custom_scenes_",
  styles:"sk_custom_styles_", deletedCategories:"sk_deleted_default_categories_",
} as const;
export type Configuration = Record<keyof typeof CONFIG_KEYS,string[]>;
const validConfig = (v: unknown) => record(v) && Object.values(v).every(stringList);
export function localConfiguration(scope=syncScope()): Configuration {
  return Object.fromEntries(Object.entries(CONFIG_KEYS).map(([name,prefix])=>[name,readStored(prefix+scope,stringList,[])])) as Configuration;
}
let running: Promise<void> | undefined;
export async function syncConfiguration(): Promise<void> {
  if(running) { await running; return syncConfiguration(); }
  const run=async()=>{
    const scope=syncScope();
    if(scope==="default"||!isCloudSyncEnabled(scope))return;
    const local=localConfiguration(scope);
    const baseKey="sk_config_base_"+scope;
    const baseline=readStored<Partial<Configuration>>(baseKey,validConfig,{});
    assertStorageHealthy();
    const session=await accountSession();
    if(!session)throw new Error("请先登录后同步设置");
    const changes=Object.fromEntries(Object.keys(CONFIG_KEYS).filter(name=>{
      const k=name as keyof Configuration; return JSON.stringify(local[k])!==JSON.stringify(baseline[k]||[]);
    }).map(name=>[name,{value:local[name as keyof Configuration],base:baseline[name as keyof Configuration]||[]}]));
    const {data,error}=await sb.rpc("merge_account_configuration",{changes,expected_account_id:session.user.id});
    if(error||!validConfig(data))throw new Error("自定义设置尚未同步，本机设置已保留");
    if(scope!==syncScope())return;
    const now=localConfiguration(scope);
    // A local edit during this request stays pending against the last fetched base.
    for(const [name,prefix] of Object.entries(CONFIG_KEYS)){
      const k=name as keyof Configuration;
      if(JSON.stringify(now[k])===JSON.stringify(local[k])){
        if(!safeSetItem(prefix+scope,JSON.stringify(data[name]||[])))throw new Error("设置未能保存在本机");
      } else {
        const removed=new Set(local[k].filter(v=>!now[k].includes(v)));
        const added=now[k].filter(v=>!local[k].includes(v));
        const merged=[...new Set([...(data[name]||[]).filter((v:string)=>!removed.has(v)),...added])];
        if(!safeSetItem(prefix+scope,JSON.stringify(merged)))throw new Error("设置未能保存在本机");
      }
    }
    if(!safeSetItem(baseKey,JSON.stringify(data)))throw new Error("设置同步状态未能保存");
    window.dispatchEvent(new Event("configuration-restored"));
  };
  running=run();
  try{await running;}finally{running=undefined;}
}
export function configurationPending(): boolean {
  const scope=syncScope(); const baseline=readStored<Partial<Configuration>>("sk_config_base_"+scope,validConfig,{});
  const local=localConfiguration(scope);
  return Object.keys(CONFIG_KEYS).some(name=>JSON.stringify(local[name as keyof Configuration])!==JSON.stringify(baseline[name as keyof Configuration]||[]));
}
