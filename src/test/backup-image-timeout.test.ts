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

it('also times out stalled cloud authorization and never starts a late download', async () => {
  vi.useFakeTimers();
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
  let finish: (value: string) => void;
  const resolve = () => new Promise<string>(done => { finish = done; });
  const pending = expect(fetchBackupImage('private source', resolve)).rejects.toThrow('本机数据不受影响');
  await vi.advanceTimersByTimeAsync(20001); await pending;
  finish!('https://late-private-source'); await Promise.resolve(); await Promise.resolve();
  expect(fetch).not.toHaveBeenCalled();
});

it('stops waiting even if an underlying request ignores cancellation', async () => {
  vi.useFakeTimers(); vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  const pending = expect(fetchBackupImage('stalled')).rejects.toThrow('备份未完成');
  await vi.advanceTimersByTimeAsync(20001); await pending;
  expect(vi.getTimerCount()).toBe(0);
});
