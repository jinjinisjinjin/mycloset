import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { diagnosticEvents, recordDiagnostic, clearDiagnosticEvents, startDiagnosticCapture,
  DIAGNOSTIC_STORAGE_KEY } from '@/lib/diagnostics';
import { createDiagnosticReport, feedbackDraft } from '@/lib/diagnosticReport';
vi.mock('@/lib/syncPreference', () => ({ syncScope: () => '8619900000000' }));

beforeEach(() => { localStorage.clear(); clearDiagnosticEvents(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-03T04:00:00Z')); });
afterEach(() => { vi.restoreAllMocks(); clearDiagnosticEvents(); vi.useRealTimers(); });

it('exports only fixed diagnostic fields, never stored credentials, error payloads or business content', () => {
  const secret = 'private-password-and-token';
  localStorage.setItem('sk_wardrobe_8619900000000', JSON.stringify([{ id: secret, imageUrl: 'data:image/png;base64,secret-photo', notes: secret }]));
  localStorage.setItem('sb-sensitive-auth-token', JSON.stringify({ access_token: secret }));
  localStorage.setItem(DIAGNOSTIC_STORAGE_KEY, JSON.stringify([
    { code: 'CLOUD_SYNC_FAILED', at: Date.now(), count: 1, message: secret, phone: '19900000000' },
    { code: secret, at: Date.now(), count: 1 },
    { code: 'constructor', at: Date.now(), count: 1 },
  ]));
  const text = createDiagnosticReport(), report = JSON.parse(text);
  expect(text).not.toMatch(/private-password|secret-photo|19900000000|8619900000000|access_token|sb-sensitive/);
  expect(report.localRecordCounts.wardrobe).toBe(1);
  expect(report.recentEvents).toHaveLength(1);
  expect(Object.keys(report.recentEvents[0]).sort()).toEqual(['at', 'code', 'count', 'label']);
  expect(localStorage.getItem('sk_wardrobe_8619900000000')).toContain(secret);
});

it('expires old events, limits storage, and coalesces repeats in the same minute', () => {
  recordDiagnostic('CLOUD_SYNC_FAILED'); recordDiagnostic('CLOUD_SYNC_FAILED');
  expect(diagnosticEvents()[0].count).toBe(2);
  for (let n = 0; n < 110; n++) { vi.advanceTimersByTime(60000); recordDiagnostic('STORAGE_FULL'); }
  expect(diagnosticEvents()).toHaveLength(100);
  vi.advanceTimersByTime(8 * 86400000);
  expect(diagnosticEvents()).toEqual([]);
  expect(JSON.parse(localStorage.getItem(DIAGNOSTIC_STORAGE_KEY)!)).toEqual([]);
});

it('keeps diagnostics bounded in memory when storage is full, without touching the wardrobe', () => {
  localStorage.setItem('sk_wardrobe_8619900000000', '["keep"]');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  expect(() => recordDiagnostic('STORAGE_FULL')).not.toThrow();
  expect(diagnosticEvents()[0].code).toBe('STORAGE_FULL');
  expect(localStorage.getItem('sk_wardrobe_8619900000000')).toBe('["keep"]');
});

it('records global failures without reading their private error payloads and removes listeners', () => {
  const stop = startDiagnosticCapture();
  window.dispatchEvent(new ErrorEvent('error', { message: 'private payload', error: new Error('secret') }));
  window.dispatchEvent(new Event('unhandledrejection'));
  stop();
  expect(diagnosticEvents().map(event => event.code)).toEqual(['SCRIPT_ERROR', 'UNHANDLED_PROMISE']);
  expect(JSON.stringify(diagnosticEvents())).not.toMatch(/private|secret/);
  window.dispatchEvent(new Event('unhandledrejection'));
  expect(diagnosticEvents()[1].count).toBe(1);
});

it('clears only diagnostics and does not describe unreadable queues as zero pending changes', () => {
  localStorage.setItem('sk_pending_wardrobe_8619900000000', 'damaged');
  localStorage.setItem('sk_outfits_8619900000000', '[{"date":"keep"}]');
  recordDiagnostic('BACKUP_EXPORT_FAILED');
  expect(JSON.parse(createDiagnosticReport()).queuedChanges.wardrobe).toBeNull();
  expect(clearDiagnosticEvents()).toBe(true);
  expect(diagnosticEvents()).toEqual([]);
  expect(localStorage.getItem('sk_outfits_8619900000000')).toBe('[{"date":"keep"}]');
});

it('adds diagnostics to a mail draft only after explicit selection and safely encodes user text', () => {
  const description = '步骤：保存失败 & subject=其他\n第二行';
  const without = new URL(feedbackDraft(description)), withReport = new URL(feedbackDraft(description, 'approved diagnostic text'));
  expect(without.searchParams.get('body')).toContain(description);
  expect(without.searchParams.get('body')).not.toContain('approved diagnostic text');
  expect(withReport.searchParams.get('body')).toContain('approved diagnostic text');
  expect(without.searchParams.get('subject')).toBe('穿什么呀问题反馈');
});
