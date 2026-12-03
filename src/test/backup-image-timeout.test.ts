import { afterEach, expect, it, vi } from 'vitest';
import { fetchBackupImage } from '@/lib/backupImage';
import { recordDiagnostic } from '@/lib/diagnostics';
vi.mock('@/lib/diagnostics', () => ({ recordDiagnostic: vi.fn() }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('aborts a stalled image body read and returns a friendly message without the private URL', async () => {
  vi.useFakeTimers();
  let signal: AbortSignal;
  vi.stubGlobal('fetch', vi.fn(async (_url, options) => {
    signal = options.signal;
    return { ok: true, blob: () => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('private URL and token')))) };
  }));
  const pending = expect(fetchBackupImage('https://private.example/token')).rejects.toThrow('本机数据不受影响');
  await vi.advanceTimersByTimeAsync(20001); await pending;
  expect(signal!.aborted).toBe(true);
  expect(recordDiagnostic).toHaveBeenCalledWith('BACKUP_IMAGE_UNAVAILABLE');
});

it('preserves successfully fetched image bytes and clears its timeout', async () => {
  vi.useFakeTimers(); const blob = new Blob(['saved pixels'], { type: 'image/png' });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => blob })));
  expect(await fetchBackupImage('blob:fixture')).toBe(blob);
  expect(vi.getTimerCount()).toBe(0);
});
