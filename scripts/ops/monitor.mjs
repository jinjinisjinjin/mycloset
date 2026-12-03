import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import { signalsFor, observedSignals, planNotifications, acknowledgeNotifications, notificationText } from './policy.mjs';

const email = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
export function createNotifier(env = process.env) {
  const host=env.OPS_SMTP_HOST, user=env.OPS_SMTP_USER, password=env.OPS_SMTP_PASSWORD;
  const to=env.OPS_ALERT_TO, from=env.OPS_SMTP_FROM||user, port=Number(env.OPS_SMTP_PORT||465);
  if (!host||!user||!password||!email.test(to||'')||!email.test(from||'')||![465,587].includes(port)) throw new Error('MAIL_CONFIGURATION_MISSING');
  const transport=nodemailer.createTransport({host:env.OPS_SMTP_CONNECT_HOST||host,port,secure:port===465,requireTLS:true,
    ...(env.OPS_SMTP_LOCAL_ADDRESS?{localAddress:env.OPS_SMTP_LOCAL_ADDRESS}:{}),tls:{servername:host,rejectUnauthorized:true},
    auth:{user,pass:password},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,logger:false,debug:false});
  return async (subject,text) => {
    try {
      const result=await transport.sendMail({from,to,subject,text,disableFileAccess:true,disableUrlAccess:true});
      return Array.isArray(result.accepted)&&result.accepted.some(address=>String(address).toLowerCase()===to.toLowerCase())&&!(result.rejected?.length);
    } catch { return false; } finally { transport.close(); }
  };
}

export async function fetchSnapshot(env=process.env,fetcher=fetch) {
  const url=new URL(env.OPS_MONITOR_URL||'');
  if(url.protocol!=='https:'||!env.OPS_MONITOR_TOKEN||env.OPS_MONITOR_TOKEN.length<32)throw new Error('MONITOR_CONFIGURATION_MISSING');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  try {
    const response=await fetcher(url,{headers:{'x-closet-monitor-key':env.OPS_MONITOR_TOKEN},signal:controller.signal,redirect:'error'});
    if (![200,503].includes(response.status)) return null;
    const text=await response.text();if(text.length>65536)return null;
    return JSON.parse(text);
  } catch{return null;}finally{clearTimeout(timer);}
}

export async function runMonitor({previous={},snapshot,notify,dryRun=false,now=Date.now()}) {
  const signals=signalsFor(snapshot,now),plan=planNotifications(previous,signals,now,6*3600000,observedSignals(snapshot,now));
  let state=plan.state,mailAccepted=false;
  if(plan.notifications.length&&!dryRun){
    mailAccepted=await notify('穿什么呀 · '+(plan.notifications.some(n=>n.kind==='alert')?'服务与用量提醒':'监测信号解除'),notificationText(plan.notifications,snapshot,now));
    if(mailAccepted)state=acknowledgeNotifications(state,plan.notifications,now);
  }
  return {state,signals:signals.map(s=>s.code),notifications:plan.notifications,mailAccepted};
}

async function saveState(filename,state) {
  await mkdir(path.dirname(filename),{recursive:true});
  const temporary=filename+'.tmp';await writeFile(temporary,JSON.stringify(state),{mode:0o600});await rename(temporary,filename);
}
async function main(){
  const dryRun=process.argv.includes('--dry-run'),test=process.argv.includes('--test-email');
  let notify;try{notify=createNotifier();}catch{if(!dryRun)throw new Error('MAIL_CONFIGURATION_MISSING');}
  if(test){
    const accepted=await notify('穿什么呀 · 告警通道测试','这是你授权配置的告警通道测试邮件。收到此邮件代表发送通道已接通；正式监测还需要启用定时任务。');
    console.log(JSON.stringify({testMailAccepted:accepted}));if(!accepted)process.exitCode=1;return;
  }
  const filename=path.resolve(process.env.OPS_STATE_PATH||'.ops-state/monitor.json');
  let previous={};try{previous=JSON.parse(await readFile(filename,'utf8'));}catch{}
  const snapshot=await fetchSnapshot();const result=await runMonitor({previous,snapshot,notify,dryRun});
  if(!dryRun)await saveState(filename,result.state);
  console.log(JSON.stringify({signals:result.signals,notificationCount:result.notifications.length,mailAccepted:result.mailAccepted,dryRun}));
  if(!dryRun&&result.notifications.length&&!result.mailAccepted)process.exitCode=1;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  main().catch(error=>{console.error(['MAIL_CONFIGURATION_MISSING','MONITOR_CONFIGURATION_MISSING'].includes(error?.message)?error.message:'MONITOR_RUN_FAILED');process.exitCode=1;});
}
