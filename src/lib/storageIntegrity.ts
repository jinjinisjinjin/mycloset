import { recordDiagnostic } from './diagnostics';
/** Invalid business data stays in place. Returning safe display defaults never grants
 * permission to overwrite it or upload an empty replacement to the cloud. */
const damaged = new Map<string, string>();
const good = new Map<string, unknown>();
let scopeResolver:()=>string=()=>{
  try{return JSON.parse(localStorage.getItem('sk_settings')||'{}').activeProfileId||'default';}catch{return 'default';}
};
export function setIntegrityScopeResolver(resolve:()=>string){scopeResolver=resolve;}
let noticeQueued = false;
function changed() {
  if (noticeQueued) return;
  noticeQueued = true;
  queueMicrotask(() => { noticeQueued = false; window.dispatchEvent(new Event("storage-integrity-changed")); });
}
export function readStored<T>(key: string, validate: (value: unknown) => boolean, fallback: T): T {
  const raw = localStorage.getItem(key);
  if (raw === null) { damaged.delete(key); good.delete(key); return fallback; }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!validate(parsed)) throw new Error("invalid shape");
    if (damaged.delete(key)) changed();
    good.set(key, parsed);
    return parsed as T;
  } catch {
    if (damaged.get(key) !== raw) { damaged.set(key, raw); recordDiagnostic('STORAGE_DAMAGED'); changed(); }
    return JSON.parse(JSON.stringify(key === "sk_settings" ? fallback : good.get(key) ?? fallback)) as T;
  }
}
export function damagedStorageKeys(scope=scopeResolver()): string[] {
  // Clear stale in-memory flags after an explicit repair or account deletion.
  for (const [key, raw] of damaged) if (localStorage.getItem(key) !== raw) damaged.delete(key);
  return [...damaged.keys()].filter(key=>["sk_settings","sk_profiles"].includes(key)||key.endsWith("_"+scope)||(scope==="default"&&["sk_wardrobe","sk_outfits","sk_favorites","sk_posts"].includes(key)));
}
export function assertStorageHealthy(): void {
  if (damagedStorageKeys().length || localStorage.getItem("sk_import_in_progress") || localStorage.getItem("sk_restore_write_lock")) throw new Error("检测到本机数据异常，已暂停写入与同步。请到账号设置导出原始数据并恢复备份。");
}
export function mayWriteStorage(key: string): boolean {
  // Auth is independently recoverable; never block logout/session rotation.
  const broken=damagedStorageKeys();
  if(!key.startsWith("sk_")||key.startsWith("sk_auth_"))return true;
  if(key==="sk_settings")return !damaged.has(key);
  return !damaged.has(key)&&broken.length===0&&!localStorage.getItem("sk_import_in_progress")&&!localStorage.getItem("sk_restore_write_lock");
}
export const stringList = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === "string");
export const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const clothingList = (v: unknown): boolean => Array.isArray(v) && v.every(x => record(x)
  && typeof x.id === "string" && typeof x.category === "string" && typeof x.imageUrl === "string"
  && stringList(x.tags) && typeof x.price === "number" && Number.isFinite(x.price)
  && Array.isArray(x.tempRange) && x.tempRange.length === 2 && x.tempRange.every(Number.isFinite)
  && typeof x.addedAt === "string");
export const outfitList = (v: unknown): boolean => Array.isArray(v) && v.every(x => record(x)
  && typeof x.date === "string" && clothingList(x.items));
export const favoriteList = (v: unknown): boolean => outfitList(v) && (v as Record<string,unknown>[]).every(x =>
  (x.favoritedAt === undefined || typeof x.favoritedAt === "string") && (x.thumbnail === undefined || typeof x.thumbnail === "string"));
export const profileList = (v: unknown): boolean => Array.isArray(v) && v.every(x => record(x)
  && typeof x.id === "string" && typeof x.name === "string"
  && ["styleTags","customStyleTags","customScenes"].every(k => x[k] === undefined || stringList(x[k])));
export const settingsShape = (v: unknown): boolean => record(v) && typeof v.activeProfileId === "string" && typeof v.priceVisible === "boolean";

export function resetStorageIntegrityMemory(){damaged.clear();good.clear();changed();}
