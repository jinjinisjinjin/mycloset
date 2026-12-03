/** Only fixed event types are retained. Never accept error messages or payloads. */
export const DIAGNOSTIC_LABELS = {
  PAGE_RENDER_FAILED: '页面显示异常',
  PAGE_LOAD_FAILED: '页面资源加载失败',
  SCRIPT_ERROR: '页面运行异常',
  UNHANDLED_PROMISE: '操作未正常完成',
  CLOUD_SYNC_FAILED: '云同步未完成',
  CLOUD_SYNC_PARTIAL: '部分数据仍待同步',
  STORAGE_FULL: '本机保存空间不足',
  STORAGE_UNAVAILABLE: '本机存储暂不可用',
  STORAGE_DAMAGED: '检测到异常本机记录',
  BACKUP_EXPORT_STARTED: '开始导出备份',
  BACKUP_EXPORT_COMPLETE: '备份保存完成',
  BACKUP_EXPORT_CANCELLED: '取消保存备份',
  BACKUP_EXPORT_FAILED: '备份导出未完成',
  BACKUP_IMAGE_UNAVAILABLE: '备份图片暂无法读取',
  BACKUP_CHECK_FAILED: '备份文件未通过检查',
  BACKUP_IMPORT_STARTED: '开始合并恢复',
  BACKUP_IMPORT_COMPLETE: '合并恢复完成',
  BACKUP_IMPORT_FAILED: '合并恢复未完成',
} as const;

export type DiagnosticCode = keyof typeof DIAGNOSTIC_LABELS;
export interface DiagnosticEvent { code: DiagnosticCode; at: number; count: number }
export const DIAGNOSTIC_STORAGE_KEY = 'sk_diagnostics_v1';
const RETENTION = 7 * 24 * 60 * 60 * 1000;
const LIMIT = 100;
let memory: DiagnosticEvent[] = [];

function clean(value: unknown, now: number): DiagnosticEvent[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): DiagnosticEvent[] => {
    if (!entry || typeof entry !== 'object') return [];
    const { code, at, count } = entry;
    if (typeof code !== 'string' || !Object.prototype.hasOwnProperty.call(DIAGNOSTIC_LABELS, code)
      || !Number.isFinite(at) || at < now - RETENTION || at > now + 60000) return [];
    return [{ code: code as DiagnosticCode, at: Math.floor(at / 60000) * 60000,
      count: Number.isInteger(count) ? Math.max(1, Math.min(999, count)) : 1 }];
  }).slice(-LIMIT);
}

export function diagnosticEvents(): DiagnosticEvent[] {
  const now = Date.now();
  let stored: DiagnosticEvent[] = [];
  try {
    const raw = localStorage.getItem(DIAGNOSTIC_STORAGE_KEY);
    stored = clean(JSON.parse(raw || '[]'), now);
    if (raw !== null && raw !== JSON.stringify(stored)) {
      try { localStorage.setItem(DIAGNOSTIC_STORAGE_KEY, JSON.stringify(stored)); } catch { /* Read remains usable. */ }
    }
  }
  catch { /* Diagnostics must not interfere with the user's records. */ }
  const merged = new Map<string, DiagnosticEvent>();
  for (const event of [...stored, ...clean(memory, now)]) {
    const key = event.code + ':' + event.at;
    const previous = merged.get(key);
    merged.set(key, { ...event, count: Math.max(event.count, previous?.count || 1) });
  }
  return [...merged.values()].sort((a, b) => a.at - b.at).slice(-LIMIT);
}

export function recordDiagnostic(code: DiagnosticCode): void {
  try {
    if (!Object.prototype.hasOwnProperty.call(DIAGNOSTIC_LABELS, code)) return;
    const at = Math.floor(Date.now() / 60000) * 60000;
    const events = diagnosticEvents();
    const existing = events.find(event => event.code === code && event.at === at);
    if (existing) existing.count = Math.min(999, existing.count + 1);
    else events.push({ code, at, count: 1 });
    memory = events.slice(-LIMIT);
    try { localStorage.setItem(DIAGNOSTIC_STORAGE_KEY, JSON.stringify(memory)); memory = []; }
    catch { /* Keep a bounded in-memory fallback if the device is full. */ }
  } catch { /* Never turn a recoverable error into another application failure. */ }
}

export function clearDiagnosticEvents(): boolean {
  memory = [];
  try { localStorage.removeItem(DIAGNOSTIC_STORAGE_KEY); return true; }
  catch { return false; }
}

export function startDiagnosticCapture(): () => void {
  diagnosticEvents();
  const onError = () => recordDiagnostic('SCRIPT_ERROR');
  const onRejection = () => recordDiagnostic('UNHANDLED_PROMISE');
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}
