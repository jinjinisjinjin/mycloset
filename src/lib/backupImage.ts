import { withRequestTimeout } from './requestTimeout';
import { recordDiagnostic } from './diagnostics';

/** Bound both headers and body reads so export always leaves its busy state. */
export async function fetchBackupImage(source: string): Promise<Blob> {
  try {
    return await withRequestTimeout(async signal => {
      const response = await fetch(source, { signal });
      if (!response.ok) throw new Error('image unavailable');
      return response.blob();
    }, 20000);
  } catch {
    recordDiagnostic('BACKUP_IMAGE_UNAVAILABLE');
    throw new Error('有图片暂时无法读取，备份未完成。本机数据不受影响，请检查网络后重试');
  }
}
