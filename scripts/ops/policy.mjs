export const SIGNALS = {
  PROBE_UNAVAILABLE: { label: '监测接口暂不可用', action: '检查 Supabase 项目和函数运行状态。', grace: 2 },
  DATABASE_UNAVAILABLE: { label: '数据服务暂不可用', action: '检查数据库服务，保留本机数据。', grace: 2 },
  AUTH_UNAVAILABLE: { label: '登录服务暂不可用', action: '检查认证服务，避免反复发送验证码。', grace: 2 },
  STORAGE_UNAVAILABLE: { label: '私密图片服务异常', action: '检查存储服务和图片桶的私有设置。', grace: 2 },
  ROW_SECURITY_DISABLED: { label: '账号数据隔离保护异常', action: '立即检查业务表的行级权限设置。', grace: 1 },
  SMS_HOUR_CAPACITY: { label: '近一小时短信名额接近或达到上限', action: '检查实际用量和防刷情况，必要时调整应用名额。', grace: 1 },
  SMS_DAY_CAPACITY: { label: '近24小时短信名额接近或达到上限', action: '检查实际用量和防刷情况，必要时调整应用名额。', grace: 1 },
  SMS_BILLING_REJECTED: { label: '最后一次短信被计费系统拒绝', action: '登录阿里云核对余额及欠费情况；下一次成功发送后解除该信号。', grace: 1 },
  SMS_CONFIGURATION: { label: '短信发送配置异常', action: '检查发信密钥、签名和模板配置。', grace: 1 },
  SMS_FAILURES: { label: '近期短信多次发送失败', action: '查看短信服务状态及投递结果。', grace: 1 },
  SMS_UNCERTAIN: { label: '存在结果尚未确认的短信投递', action: '核对服务商投递结果；费用保护名额仍计入。', grace: 1 },
  CAPACITY_UNAVAILABLE: { label: '容量用量暂时无法完整核对', action: '检查容量统计接口、文件大小元数据和预警预算配置。', grace: 2 },
  STORAGE_BUDGET: { label: '本App图片存储接近或达到预警预算', action: '核对整个组织的存储用量及其它项目，再决定优化图片或扩容；不要直接删除用户图片。', grace: 1 },
  DATABASE_BUDGET: { label: '数据库接近或达到预警预算', action: '核对数据库用量并评估扩容；保留用户数据。', grace: 1 },
};

function validCapacity(value) {
  return value&&Number.isSafeInteger(value.used)&&value.used>=0&&Number.isSafeInteger(value.budget)&&value.budget>0;
}

export function signalsFor(snapshot, now = Date.now()) {
  if (!snapshot || snapshot.schemaVersion !== 1 || !snapshot.checks
    || !Number.isFinite(Date.parse(snapshot.observedAt))
    || Math.abs(now - Date.parse(snapshot.observedAt)) > 15 * 60000) {
    return [{ code: 'PROBE_UNAVAILABLE', level: 'critical' }];
  }
  const signals = [];
  for (const [check, code] of [['database','DATABASE_UNAVAILABLE'],['authentication','AUTH_UNAVAILABLE'],['privateStorage','STORAGE_UNAVAILABLE']]) {
    if (snapshot.checks[check] !== true) signals.push({ code, level: 'critical' });
  }
  if (snapshot.checks.database && snapshot.checks.rowSecurity !== true) signals.push({ code: 'ROW_SECURITY_DISABLED', level: 'critical' });
  const sms = snapshot.sms;
  const validSms=sms&&[sms.hour?.used,sms.day?.used,sms.failedRecent,sms.stalledRecent].every(v=>Number.isSafeInteger(v)&&v>=0)
    &&[sms.hour?.limit,sms.day?.limit].every(v=>Number.isSafeInteger(v)&&v>0);
  if (validSms) {
    for (const [period, code] of [['hour','SMS_HOUR_CAPACITY'],['day','SMS_DAY_CAPACITY']]) {
      const value = sms[period];
      if (Number.isSafeInteger(value?.used) && value.used >= 0 && Number.isSafeInteger(value?.limit) && value.limit > 0 && value.used / value.limit >= .8) {
        signals.push({ code, level: value.used >= value.limit ? 'critical' : 'warning' });
      }
    }
    if (sms.lastOutcome?.status === 'failed' && sms.lastOutcome.failureCode === 'billing') signals.push({ code: 'SMS_BILLING_REJECTED', level: 'critical' });
    if (sms.lastOutcome?.status === 'failed' && sms.lastOutcome.failureCode === 'configuration') signals.push({ code: 'SMS_CONFIGURATION', level: 'critical' });
    if (Number.isSafeInteger(sms.failedRecent) && sms.failedRecent >= 3) signals.push({ code: 'SMS_FAILURES', level: 'warning' });
    if (Number.isSafeInteger(sms.stalledRecent) && sms.stalledRecent > 0) signals.push({ code: 'SMS_UNCERTAIN', level: 'warning' });
  } else if (snapshot.checks.database) signals.push({ code: 'PROBE_UNAVAILABLE', level: 'critical' });
  if(snapshot.capacityExpected===true){
    const capacity=snapshot.capacity;
    if(!validCapacity(capacity?.storage)||!validCapacity(capacity?.database))signals.push({code:'CAPACITY_UNAVAILABLE',level:'warning'});
    for(const [key,code] of [['storage','STORAGE_BUDGET'],['database','DATABASE_BUDGET']]){
      const value=capacity?.[key];
      if(validCapacity(value)&&value.used/value.budget>=.8)signals.push({code,level:value.used>=value.budget?'critical':'warning'});
    }
  }
  return signals;
}

function cleanState(state) {
  const entries = Object.entries(state?.incidents || {}).filter(([key, value]) => Object.hasOwn(SIGNALS, key) && value && typeof value === 'object');
  return Object.fromEntries(entries.map(([key, value]) => [key, {
    active: value.active === true,
    consecutive: Number.isSafeInteger(value.consecutive) ? Math.max(0,Math.min(100000,value.consecutive)) : 0,
    notifiedAt: Number.isFinite(value.notifiedAt) ? Math.max(0,value.notifiedAt) : 0,
    notifiedLevel: value.notifiedLevel === 'critical' ? 'critical' : 'warning',
    level: value.level === 'critical' ? 'critical' : 'warning',
  }]));
}

export function observedSignals(snapshot, now = Date.now()) {
  if (!snapshot || snapshot.schemaVersion!==1 || !snapshot.checks || !Number.isFinite(Date.parse(snapshot.observedAt))
    || Math.abs(now-Date.parse(snapshot.observedAt))>15*60000) return ['PROBE_UNAVAILABLE'];
  const observed=['PROBE_UNAVAILABLE','DATABASE_UNAVAILABLE','AUTH_UNAVAILABLE','STORAGE_UNAVAILABLE'];
  if(snapshot.checks.database===true)observed.push('ROW_SECURITY_DISABLED');
  const sms=snapshot.sms;
  if(sms&&[sms.hour?.used,sms.day?.used,sms.failedRecent,sms.stalledRecent].every(v=>Number.isSafeInteger(v)&&v>=0)
    &&[sms.hour?.limit,sms.day?.limit].every(v=>Number.isSafeInteger(v)&&v>0)){
    observed.push('SMS_HOUR_CAPACITY','SMS_DAY_CAPACITY','SMS_FAILURES','SMS_UNCERTAIN');
    if(sms.lastOutcome?.status==='sent')observed.push('SMS_BILLING_REJECTED','SMS_CONFIGURATION');
    if(sms.lastOutcome?.failureCode==='billing')observed.push('SMS_BILLING_REJECTED');
    if(sms.lastOutcome?.failureCode==='configuration')observed.push('SMS_CONFIGURATION');
  }
  if(snapshot.capacityExpected===true){
    observed.push('CAPACITY_UNAVAILABLE');
    if(validCapacity(snapshot.capacity?.storage))observed.push('STORAGE_BUDGET');
    if(validCapacity(snapshot.capacity?.database))observed.push('DATABASE_BUDGET');
  }
  return observed;
}

export function planNotifications(previous, signals, now = Date.now(), reminderMs = 6 * 3600000, observed = Object.keys(SIGNALS)) {
  const old = cleanState(previous), incidents = {}, notifications = [];
  const current = new Map(signals.filter(signal => Object.hasOwn(SIGNALS,signal.code)).map(signal => [signal.code,signal]));
  for (const [code, signal] of current) {
    const prior = old[code];
    const level = signal.level === 'critical' ? 'critical' : 'warning';
    const item = { active: true, consecutive: prior?.active ? prior.consecutive + 1 : 1,
      notifiedAt: prior?.notifiedAt || 0, notifiedLevel: prior?.notifiedLevel || level, level };
    incidents[code] = item;
    if (item.consecutive >= SIGNALS[code].grace && (!item.notifiedAt
      || (level === 'critical' && item.notifiedLevel !== 'critical') || now - item.notifiedAt >= reminderMs)) {
      notifications.push({ code, level, kind: 'alert' });
    }
  }
  for (const [code, prior] of Object.entries(old)) {
    if (!current.has(code) && !observed.includes(code)) { incidents[code]=prior; continue; }
    if (!current.has(code) && prior.notifiedAt) {
      incidents[code] = { ...prior, active: false, consecutive: 0 };
      notifications.push({ code, level: prior.level, kind: 'recovery' });
    }
  }
  return { state: { version: 1, incidents }, notifications };
}

export function acknowledgeNotifications(state, notifications, now = Date.now()) {
  const incidents = cleanState(state);
  for (const event of notifications) {
    if (!incidents[event.code]) continue;
    if (event.kind === 'recovery') delete incidents[event.code];
    else incidents[event.code] = { ...incidents[event.code], notifiedAt: now, notifiedLevel: event.level };
  }
  return { version: 1, incidents };
}

export function notificationText(notifications, snapshot, now = Date.now()) {
  const lines = ['穿什么呀 · 服务与用量监测', new Date(now).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}), ''];
  for (const event of notifications) {
    if (!Object.hasOwn(SIGNALS,event.code)) continue;
    lines.push(`${event.kind === 'recovery' ? '信号解除' : '需要关注'}：${SIGNALS[event.code].label}`);
    if (event.kind !== 'recovery') lines.push(SIGNALS[event.code].action);
  }
  for (const [period, label] of [['hour','近1小时'],['day','近24小时']]) {
    const value = snapshot?.sms?.[period];
    if (Number.isSafeInteger(value?.used) && value.used>=0 && Number.isSafeInteger(value?.limit) && value.limit>0) lines.push(`${label}应用短信名额：${value.used}/${value.limit}`);
  }
  for(const [key,label] of [['storage','本项目文件存储'],['database','本项目数据库']]){
    const value=snapshot?.capacity?.[key];
    if(validCapacity(value))lines.push(`${label}：${(value.used/1048576).toFixed(1)} MiB / 预警预算 ${(value.budget/1048576).toFixed(0)} MiB`);
  }
  if(snapshot?.capacityExpected===true)lines.push('容量预算是本App的预警线，不是整组织的剩余额度或账单。月流量账期统计尚未接入，请在 Supabase 用量页核对。');
  lines.push('', '本邮件根据定期检查结果生成；实际计费余额请到阿里云控制台核对。');
  return lines.join('\n');
}
