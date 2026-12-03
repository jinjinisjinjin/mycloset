import { Capacitor } from '@capacitor/core';
import { APP_VERSION, FEEDBACK_EMAIL } from './appInfo';
import { diagnosticEvents, DIAGNOSTIC_LABELS } from './diagnostics';
import { syncScope } from './syncPreference';

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function count(key: string): number | null {
  const value = read(key); return Array.isArray(value) ? value.length : null;
}
function queuedCount(scope: string): number | null {
  try { return localStorage.getItem('sk_pending_wardrobe_' + scope) === null
    ? 0 : count('sk_pending_wardrobe_' + scope); } catch { return null; }
}

export function createDiagnosticReport(): string {
  let scope: string | null = null;
  try { scope = syncScope(); } catch { /* Unavailable counts remain explicit. */ }
  const pending = (kind: string) => {
    if (!scope) return null;
    try { return localStorage.getItem(`sk_pending_${kind}_${scope}`) !== null; } catch { return null; }
  };
  const platform = Capacitor.getPlatform();
  // Deliberately build a fixed report; never serialize settings, user agents,
  // errors, account IDs, storage keys, credentials, free text or business rows.
  return JSON.stringify({
    format: 'closet-diagnostics-v1',
    appVersion: APP_VERSION,
    generatedAt: new Date().toISOString(),
    platform: ['android', 'ios', 'web'].includes(platform) ? platform : 'unknown',
    systemReportsOnline: navigator.onLine,
    localRecordCounts: scope ? {
      wardrobe: count('sk_wardrobe_' + scope),
      outfits: count('sk_outfits_' + scope),
      favorites: count('sk_favorites_' + scope),
    } : null,
    queuedChanges: { wardrobe: scope ? queuedCount(scope) : null,
      outfits: pending('outfits'), favorites: pending('favorites') },
    recentEvents: diagnosticEvents().map(event => ({
      code: event.code, label: DIAGNOSTIC_LABELS[event.code],
      at: new Date(event.at).toISOString(), count: event.count,
    })),
  }, null, 2);
}

export async function saveDiagnosticReport(report: string): Promise<boolean> {
  const { saveBackupFile } = await import('./dataBackup');
  return saveBackupFile(new TextEncoder().encode(report),
    '穿什么呀排查信息-' + new Date().toLocaleDateString('sv-SE') + '.json');
}

export function feedbackDraft(description: string, report?: string): string {
  const body = ['问题与操作步骤：', description.trim(), '',
    ...(report ? ['经本人选择附带的排查信息：', report] : [])].join('\n');
  return `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('穿什么呀问题反馈')}&body=${encodeURIComponent(body)}`;
}
