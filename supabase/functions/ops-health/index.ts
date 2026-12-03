// Private aggregate probe for an independent external monitor. No sending API.
function equalSecret(left: string, right: string): boolean {
  if (left.length !== right.length || left.length < 32) return false;
  let diff = 0; for (let n=0;n<left.length;n++) diff |= left.charCodeAt(n)^right.charCodeAt(n);
  return diff === 0;
}
Deno.serve(async (request: Request) => {
  const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  const expected=Deno.env.get('OPS_MONITOR_TOKEN')||'';
  if (!equalSecret(request.headers.get('x-closet-monitor-key')||'',expected)) return json({error:'Unauthorized'},401);
  if (request.method!=='GET') return json({error:'Method not allowed'},405);
  const base=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  async function read(path:string,method='GET') {
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
    try {
      const response=await fetch(base+path,{method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
        ...(method==='POST'?{body:'{}'}:{}),signal:controller.signal});
      if(!response.ok)return null;
      return await response.json();
    }catch{return null;}finally{clearTimeout(timer);}
  }
  const [database,auth,storage,usage]=await Promise.all([
    read('/rest/v1/rpc/ops_health_snapshot','POST'),read('/auth/v1/health'),read('/storage/v1/bucket/clothing-images'),
    read('/rest/v1/rpc/ops_capacity_snapshot','POST'),
  ]);
  const checks={database:database?.schemaVersion===1,authentication:!!auth,privateStorage:!!storage&&storage.public===false,
    rowSecurity:database?.rowSecurityEnabled===true};
  const sms=database?.sms;
  const validSms=sms&&[sms.hour?.used,sms.hour?.limit,sms.day?.used,sms.day?.limit,sms.failedRecent,sms.stalledRecent].every(v=>Number.isSafeInteger(v)&&v>=0);
  const last=sms?.lastOutcome;
  const safeLast=last&&['sent','failed'].includes(last.status)?{
    status:last.status,failureCode:['billing','configuration','provider','delivery_unknown'].includes(last.failureCode)?last.failureCode:null,
    at:typeof last.at==='string'&&Number.isFinite(Date.parse(last.at))?new Date(last.at).toISOString():null,
  }:null;
  const count=(value:unknown):value is number=>Number.isSafeInteger(value)&&Number(value)>=0;
  const budget=(name:string)=>{const value=Number(Deno.env.get(name));return count(value)&&value>0?value:null;};
  const storageBudget=budget('OPS_STORAGE_BUDGET_BYTES'),databaseBudget=budget('OPS_DATABASE_BUDGET_BYTES');
  const validUsage=usage?.schemaVersion===1&&[usage.databaseBytes,usage.storageBytes,usage.storedFiles,
    usage.unmeasuredFiles,usage.accounts?.count,usage.accounts?.maxClothes,usage.accounts?.totalClothes,
    usage.accounts?.maxImageBytes,usage.accounts?.unassignedClothes].every(count);
  const capacity=validUsage?{
    database:{used:usage.databaseBytes,budget:databaseBudget},
    storage:usage.unmeasuredFiles===0?{used:usage.storageBytes,budget:storageBudget}:null,
    storedFiles:usage.storedFiles,
    accounts:{count:usage.accounts.count,maxClothes:usage.accounts.maxClothes,totalClothes:usage.accounts.totalClothes,
      maxImageBytes:usage.accounts.maxImageBytes,unassignedClothes:usage.accounts.unassignedClothes},
    // Billing-period egress cannot be inferred from stored bytes or client counters.
    egress:{status:'not_connected'},
  }:null;
  const capacityHealthy=!!capacity?.storage&&!!storageBudget&&!!databaseBudget;
  const body={schemaVersion:1,observedAt:new Date().toISOString(),checks,
    capacityExpected:true,capacity,
    sms:validSms?{hour:{used:sms.hour.used,limit:sms.hour.limit},day:{used:sms.day.used,limit:sms.day.limit},
      failedRecent:sms.failedRecent,stalledRecent:sms.stalledRecent,lastOutcome:safeLast}:null};
  return json(body,Object.values(checks).every(Boolean)&&validSms&&capacityHealthy?200:503);
});
