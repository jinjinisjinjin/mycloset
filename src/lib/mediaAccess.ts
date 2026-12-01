import { withRequestTimeout } from "./requestTimeout";
import { sb } from "./supabase";

const projectUrl = import.meta.env.VITE_SUPABASE_URL.replace(/\/$/, "");

export function storageImagePath(source: string): string | null {
  try {
    const url = new URL(source);
    if (url.origin !== projectUrl) return null;
    const match = /^\/storage\/v1\/object\/(?:public|sign|authenticated)\/clothing-images\/(.+)$/.exec(url.pathname);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

export async function downloadAccountImage(source: string): Promise<Blob> {
  const path = storageImagePath(source);
  if (!path) throw new Error("图片地址无效");
  const { data, error } = await sb.storage.from("clothing-images").createSignedUrl(path, 300);
  if (error || !data) throw new Error("无法访问这张图片，请确认账号和网络");
  return withRequestTimeout(async (signal) => {
    const response = await fetch(data.signedUrl, { signal });
    if (!response.ok) throw new Error("图片下载失败，请重试");
    return response.blob();
  }, 20000);
}
