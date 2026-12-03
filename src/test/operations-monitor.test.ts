// @vitest-environment node
import {expect,it,vi} from 'vitest';
import {signalsFor,planNotifications,acknowledgeNotifications,notificationText} from '../../scripts/ops/policy.mjs';
import {runMonitor,fetchSnapshot} from '../../scripts/ops/monitor.mjs';
const now=Date.parse('2026-12-03T05:00:00Z');
const healthy=()=>({schemaVersion:1,observedAt:new Date(now).toISOString(),checks:{database:true,authentication:true,privateStorage:true,rowSecurity:true},
 sms:{hour:{used:0,limit:10},day:{used:0,limit:30},failedRecent:0,stalledRecent:0,lastOutcome:{status:'sent'}}});
it('alerts at 80 percent and escalates at the hard cap without exposing provider payloads',()=>{
 const snapshot=healthy();snapshot.sms.hour.used=8;snapshot.sms.day.used=24;
 expect(signalsFor(snapshot,now)).toEqual([{code:'SMS_HOUR_CAPACITY',level:'warning'},{code:'SMS_DAY_CAPACITY',level:'warning'}]);
 let plan=planNotifications({},signalsFor(snapshot,now),now);const state=acknowledgeNotifications(plan.state,plan.notifications,now);
 expect(planNotifications(state,signalsFor(snapshot,now),now+60000).notifications).toEqual([]);
 snapshot.sms.hour.used=10;plan=planNotifications(state,signalsFor(snapshot,now),now+120000);
 expect(plan.notifications).toEqual([{code:'SMS_HOUR_CAPACITY',level:'critical',kind:'alert'}]);
});
it('requires two consecutive failed checks, then sends only one recovery',async()=>{
 const notify=vi.fn(async()=>true);
 let r=await runMonitor({previous:{},snapshot:null,notify,now});expect(notify).not.toHaveBeenCalled();
 r=await runMonitor({previous:r.state,snapshot:null,notify,now:now+300000});expect(notify).toHaveBeenCalledOnce();
 r=await runMonitor({previous:r.state,snapshot:healthy(),notify,now:now+600000});expect(r.notifications[0].kind).toBe('recovery');
 r=await runMonitor({previous:r.state,snapshot:healthy(),notify,now:now+700000});expect(r.notifications).toEqual([]);expect(notify).toHaveBeenCalledTimes(2);
});
it('retries failed delivery and failed recovery without marking either as sent',async()=>{
 const snapshot=healthy();snapshot.sms.day.used=30;const notify=vi.fn(async()=>false);
 let r=await runMonitor({previous:{},snapshot,notify,now});expect(r.mailAccepted).toBe(false);
 r=await runMonitor({previous:r.state,snapshot,notify,now:now+60000});expect(r.notifications).toHaveLength(1);
 notify.mockResolvedValue(true);r=await runMonitor({previous:r.state,snapshot,notify,now:now+120000});
 notify.mockResolvedValue(false);r=await runMonitor({previous:r.state,snapshot:healthy(),notify,now:now+180000});expect(r.notifications[0].kind).toBe('recovery');
 notify.mockResolvedValue(true);r=await runMonitor({previous:r.state,snapshot:healthy(),notify,now:now+240000});expect(r.notifications[0].kind).toBe('recovery');
 expect(Object.keys(r.state.incidents)).toHaveLength(0);
});
it('does not call an unknown SMS outcome recovered while the entire probe is down',async()=>{
 const snapshot=healthy();snapshot.sms.day.used=30;const notify=vi.fn(async()=>true);
 const first=await runMonitor({previous:{},snapshot,notify,now});
 const next=await runMonitor({previous:first.state,snapshot:null,notify,now:now+300000});
 expect(next.notifications.some(n=>n.kind==='recovery')).toBe(false);
 expect(next.state.incidents.SMS_DAY_CAPACITY.active).toBe(true);
});
it('keeps a billing signal until a later successful delivery and never includes phone numbers in mail',async()=>{
 const snapshot=healthy();snapshot.sms.lastOutcome={status:'failed',failureCode:'billing',phone:'19900000000',otp:'123456'} as never;
 const notify=vi.fn(async()=>true);let r=await runMonitor({previous:{},snapshot,notify,now});
 expect(r.signals).toContain('SMS_BILLING_REJECTED');expect(notificationText(r.notifications,snapshot,now)).not.toMatch(/19900000000|123456/);
 const unknown=healthy();unknown.sms.lastOutcome={status:'failed',failureCode:'provider'} as never;
 r=await runMonitor({previous:r.state,snapshot:unknown,notify,now:now+300000});expect(r.notifications).toEqual([]);
 r=await runMonitor({previous:r.state,snapshot:healthy(),notify,now:now+600000});expect(r.notifications[0].kind).toBe('recovery');
});
it('supports dry runs, repeats unresolved alarms only after six hours, and strips unknown state fields',async()=>{
 const snapshot=healthy();snapshot.sms.day.used=30;const notify=vi.fn(async()=>true);
 const dry=await runMonitor({previous:{},snapshot,notify,dryRun:true,now});expect(notify).not.toHaveBeenCalled();expect(dry.notifications).toHaveLength(1);
 const sent=await runMonitor({previous:dry.state,snapshot,notify,now});
 const late={...snapshot,observedAt:new Date(now+7*3600000).toISOString()};
 const repeat=await runMonitor({previous:sent.state,snapshot:late,notify,now:now+7*3600000});expect(repeat.notifications).toHaveLength(1);
 expect(JSON.stringify(planNotifications({incidents:{unknown:{secret:'never export'}}},[],now))).not.toContain('secret');
});
it('uses a private header, refuses redirects, and never follows arbitrary notification destinations',async()=>{
 const fetcher=vi.fn(async()=>new Response(JSON.stringify(healthy()),{status:200}));
 const env={OPS_MONITOR_URL:'https://service.example/health',OPS_MONITOR_TOKEN:'x'.repeat(40)};
 expect(await fetchSnapshot(env,fetcher)).toEqual(healthy());
 expect(fetcher).toHaveBeenCalledWith(expect.any(URL),expect.objectContaining({redirect:'error',headers:{'x-closet-monitor-key':env.OPS_MONITOR_TOKEN}}));
 await expect(fetchSnapshot({...env,OPS_MONITOR_URL:'http://untrusted.example'},fetcher)).rejects.toThrow('MONITOR_CONFIGURATION_MISSING');
});
it('does not treat malformed or stale monitoring data as healthy',()=>{
 const malformed=healthy();malformed.sms.hour.limit=0;
 expect(signalsFor(malformed,now)).toContainEqual({code:'PROBE_UNAVAILABLE',level:'critical'});
 const stale={...healthy(),observedAt:new Date(now-3600000).toISOString()};
 expect(signalsFor(stale,now)).toEqual([{code:'PROBE_UNAVAILABLE',level:'critical'}]);
});

it('warns at capacity budgets, escalates at the limit and uses only measured safe values',async()=>{
 const snapshot={...healthy(),capacityExpected:true,capacity:{storage:{used:800,budget:1000},database:{used:1000,budget:1000},owner:'never-mail-owner'}};
 const notify=vi.fn(async()=>true);const r=await runMonitor({previous:{},snapshot,notify,now});
 expect(r.signals).toEqual(['STORAGE_BUDGET','DATABASE_BUDGET']);
 expect(r.notifications.map(n=>n.level)).toEqual(['warning','critical']);
 const mail=notificationText(r.notifications,snapshot,now);expect(mail).not.toContain('never-mail-owner');expect(mail).toContain('预警预算');expect(mail).toContain('月流量账期统计尚未接入');
});
it('preserves previous capacity incidents when statistics disappear and retries capacity-check warnings',async()=>{
 const snapshot={...healthy(),capacityExpected:true,capacity:{storage:{used:1000,budget:1000},database:{used:1,budget:1000}}};
 const notify=vi.fn(async()=>true);let r=await runMonitor({previous:{},snapshot,notify,now});
 const unavailable={...healthy(),capacityExpected:true,capacity:null};
 r=await runMonitor({previous:r.state,snapshot:unavailable,notify,now:now+60000});expect(r.notifications).toEqual([]);
 expect(r.state.incidents.STORAGE_BUDGET.active).toBe(true);
 r=await runMonitor({previous:r.state,snapshot:unavailable,notify,now:now+120000});expect(r.notifications).toEqual([{code:'CAPACITY_UNAVAILABLE',level:'warning',kind:'alert'}]);
 r=await runMonitor({previous:r.state,snapshot:{...snapshot,capacity:{...snapshot.capacity,storage:{used:100,budget:1000}}},notify,now:now+180000});
 expect(r.notifications.map(n=>n.code).sort()).toEqual(['CAPACITY_UNAVAILABLE','STORAGE_BUDGET']);expect(r.notifications.every(n=>n.kind==='recovery')).toBe(true);
});
