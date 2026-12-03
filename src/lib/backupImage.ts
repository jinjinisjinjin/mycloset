import { recordDiagnostic } from './diagnostics';

/** One deadline covers cache lookup, cloud authorization and body reading.
 * Race as well as abort: an SDK lookup may not support AbortSignal. */
export async function fetchBackupImage(
  source: string,
  resolve: (source: string) => Promise<string> = async value => value,
): Promise<Blob> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(new Error('image deadline')); }, 20000);
  });
  try {
    const operation = (async () => {
      const resolved = await resolve(source);
      if (controller.signal.aborted || !resolved) throw new Error('image unavailable');
      const response = await fetch(resolved, { signal: controller.signal });
      if (!response.ok) throw new Error('image unavailable');
      return response.blob();
    })();
    return await Promise.race([operation, deadline]);
  } catch {
    recordDiagnostic('BACKUP_IMAGE_UNAVAILABLE');
    throw new Error('有图片暂时无法读取，备份未完成。本机数据不受影响，请检查网络后重试');
  } finally { clearTimeout(timer!); }
}
