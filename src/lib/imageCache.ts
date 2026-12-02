import { storageImagePath, downloadAccountImage } from "./mediaAccess";
import { syncScope } from "./syncPreference";
/**
 * ── 图片本地缓存层 (IndexedDB) ──
 *
 * 功能：
 * - 缓存云端图片到本地 IndexedDB，离线可秒开
 * - 按 LRU 策略自动清理，低存储空间时淘汰旧缓存
 * - 删除衣物时同步清理对应缓存
 */

const DB_NAME = "closet_image_cache";
const DB_VERSION = 1;
const STORE_NAME = "images";
const MAX_CACHE_MB = 50; // 最大缓存 50MB
let cacheGeneration = 0;
export function imageCacheGeneration(){return cacheGeneration;}
const LOW_STORAGE_WARN_MB = 5; // 低于 5MB 触发清理

/** 本地图片引用前缀：未登录用户图片存 IndexedDB，imageUrl 仅保存 `local://<key>` 引用 */
export const LOCAL_PREFIX = "local://";

interface CacheEntry {
  key: string;       // 缓存键（与云端路径对应）
  blob: Blob;        // 图片二进制
  timestamp: number; // 最后访问时间
  size: number;      // 字节数
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** 保存图片到缓存 */
export async function cacheImage(key: string, blob: Blob): Promise<void> {
  const db = await openDB();
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.put({ key, blob, timestamp: Date.now(), size: blob.size });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB cache transaction failed"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB cache transaction aborted"));
    });
  } finally {
    db.close();
  }
}

/** 从缓存读取图片，返回 Object URL */
export async function getCachedImage(key: string): Promise<string | null> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const entry = await new Promise<CacheEntry | undefined>((resolve, reject) => {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!entry) return null;

    // 更新时间戳
    void updateTimestamp(key);

    return URL.createObjectURL(entry.blob);
  } catch (error: unknown) {
    console.warn(`[imageCache] 缓存读取失败: ${key}`, error);
    return null;
  }
}

/** 从缓存读取原始 Blob（不生成 ObjectURL），供上传/绘制使用 */
export async function getCachedBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const entry = await new Promise<CacheEntry | undefined>((resolve, reject) => {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return entry ? entry.blob : null;
  } catch (error: unknown) {
    console.warn(`[imageCache] Blob 读取失败: ${key}`, error);
    return null;
  }
}

/**
 * 解析图片源：
 * - `local://<key>` → 从 IndexedDB 取 Blob 生成 ObjectURL
 * - 其余（data:/https:）→ 原样返回
 */
function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function resolveImageSrc(src: string): Promise<string> {
  if (!src) return "";
  if (src.startsWith(LOCAL_PREFIX)) {
    const blob = await getCachedBlob(src.slice(LOCAL_PREFIX.length));
    return blob ? blobDataUrl(blob) : "";
  }
  if (storageImagePath(src)) {
    const scope = syncScope();
    const generation = cacheGeneration;
    const key = `account_${scope}_${cacheKeyFromUrl(src)}`;
    const cached = await getCachedBlob(key);
    if (cached) return blobDataUrl(cached);
    const blob = await downloadAccountImage(src);
    if (generation !== cacheGeneration || scope !== syncScope()) return "";
    await ensureCacheSpace(blob.size);
    await cacheImage(key, blob);
    return blobDataUrl(blob);
  }
  return src;
}

/** 更新访问时间戳 */
async function updateTimestamp(key: string): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const entry = await new Promise<CacheEntry | undefined>((resolve, reject) => {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (entry) {
      entry.timestamp = Date.now();
      store.put(entry);
    }
    db.close();
  } catch (error: unknown) {
    console.warn(`[imageCache] 更新时间戳失败: ${key}`, error);
  }
}

/** 删除指定缓存 */
export async function removeCachedImage(key: string): Promise<void> {
  const db = await openDB();
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(key);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB delete transaction failed"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB delete transaction aborted"));
    });
  } finally {
    db.close();
  }
}

/** 清空全部图片缓存（注销账号时使用） */
export async function clearAllImageCache(): Promise<void> {
  cacheGeneration++;
  const db = await openDB();
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).clear();
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB clear transaction failed"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB clear transaction aborted"));
    });
  } finally {
    db.close();
  }
}

/** 按 key 前缀批量删除（如删除某衣物的所有变体） */
export async function removeCachedImagesByPrefix(prefix: string): Promise<void> {
  const db = await openDB();
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const keys = await new Promise<string[]>((resolve, reject) => {
      const req = store.getAllKeys();
      req.onsuccess = () => resolve(req.result as string[]);
      req.onerror = () => reject(req.error);
    });
    keys.filter(k => k.startsWith(prefix)).forEach(k => store.delete(k));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB prefix delete transaction failed"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB prefix delete transaction aborted"));
    });
  } finally {
    db.close();
  }
}

/** 估算当前缓存总大小 (MB) */
async function getCacheSizeMB(): Promise<number> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const entries = await new Promise<CacheEntry[]>((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const total = entries.reduce((sum, e) => sum + (e.size || 0), 0);
    return total / (1024 * 1024);
  } catch (error: unknown) {
    console.warn("[imageCache] 统计缓存大小失败:", error);
    return 0;
  }
}

/**
 * LRU 淘汰：删除最旧未访问的缓存，直到低于目标大小 (MB)。
 */
async function evictLRU(targetMB: number): Promise<void> {
  const db = await openDB();
  try {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);

    const entries = await new Promise<CacheEntry[]>((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

    // 按时间戳升序（最旧的在前）
    entries.sort((a, b) => a.timestamp - b.timestamp);

    let currentSize = entries.reduce((s, e) => s + e.size, 0);
    const targetBytes = targetMB * 1024 * 1024;

    for (const entry of entries) {
      if (entry.key.startsWith("local_")) continue;
      if (currentSize <= targetBytes) break;
      store.delete(entry.key);
      currentSize -= entry.size;
      console.log(`[imageCache] LRU 淘汰: ${entry.key}`);
    }

    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB LRU transaction failed"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB LRU transaction aborted"));
    });
  } finally {
    db.close();
  }
}

/**
 * 写入前自动检查空间，必要时触发 LRU 淘汰。
 */
export async function ensureCacheSpace(neededBytes: number): Promise<void> {
  const currentMB = await getCacheSizeMB();
  const neededMB = neededBytes / (1024 * 1024);
  if (currentMB + neededMB > MAX_CACHE_MB) {
    console.log(`[imageCache] 缓存空间不足 (${currentMB.toFixed(1)}MB)，触发 LRU 淘汰`);
    await evictLRU(MAX_CACHE_MB - neededMB - 2);
  }
}

/**
 * 检查可用存储空间 (navigator.storage)，低于阈值时淘汰。
 * 注意：Safari 可能不支持 navigator.storage.estimate()。
 */
export async function checkStoragePressure(): Promise<void> {
  try {
    if ("storage" in navigator && "estimate" in navigator.storage) {
      const est = await navigator.storage.estimate();
      if (est.quota && est.usage) {
        const remainingMB = (est.quota - est.usage) / (1024 * 1024);
        if (remainingMB < LOW_STORAGE_WARN_MB) {
          console.log(`[imageCache] 存储空间紧张 (剩余 ${remainingMB.toFixed(1)}MB)，触发 LRU 淘汰`);
          await evictLRU(remainingMB - 1);
        }
      }
    }
  } catch (error: unknown) {
    console.warn("[imageCache] 检查设备存储空间失败:", error);
  }
}

/** 从 URL 生成缓存 key：提取 path 部分 */
export function cacheKeyFromUrl(url: string): string {
  try {
    const u = new URL(url);
    // 去掉 query params，只用 path
    return u.pathname.replace(/^\//, "").replace(/\//g, "_");
  } catch {
    return url.replace(/[^a-zA-Z0-9_-]/g, "_").slice(-80);
  }
}

/**
 * ── 用户上传图片的本地预览缓存 ──
 * 保存时把图片压缩到 400px 宽，下次打开衣橱秒开。
 */
export async function cacheUploadPreview(itemId: string, imageUrl: string): Promise<void> {
  try {
    // 如果已经是云端 URL，下载后压缩缓存（用 cloud URL 的 key）
    if (imageUrl.startsWith("https://")) {
      // 先检查是否已有缓存
      const existing = await getCachedImage(cacheKeyFromUrl(imageUrl));
      if (existing) { URL.revokeObjectURL(existing); return; }
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      let resp: Response;
      try {
        resp = await fetch(await resolveImageSrc(imageUrl), { signal: controller.signal });
      } finally {
        clearTimeout(timeoutId);
      }
      if (!resp.ok) {
        console.warn(`[imageCache] 图片下载失败: ${resp.status} ${imageUrl}`);
        return;
      }
      const cloudBlob = await resp.blob();
      // 压缩
      const compressed = await compressImage(cloudBlob, 400);
      await cacheImage(cacheKeyFromUrl(imageUrl), compressed);
      return;
    }
    // base64/blob → 直接压缩缓存
    const resp = await fetch(imageUrl);
    const blob = await resp.blob();
    const compressed = await compressImage(blob, 400);
    // 用 itemId both as key
    await cacheImage(`preview_${itemId}`, compressed);
  } catch (e) {
    console.warn("[imageCache] 上传预览缓存失败:", e);
  }
}

/** 压缩图片至指定最大宽度 */
async function compressImage(blob: Blob, maxWidth: number): Promise<Blob> {
  const url = URL.createObjectURL(blob);
  let img: HTMLImageElement;
  try {
    img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Image decode failed"));
      i.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
  const scale = Math.min(1, maxWidth / img.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is unavailable");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => b ? resolve(b) : reject(new Error("toBlob failed")), "image/jpeg", 0.75);
  });
}

/** 读取上传预览缓存 */
export async function getCachedUploadPreview(itemId: string): Promise<string | null> {
  return getCachedImage(`preview_${itemId}`);
}
