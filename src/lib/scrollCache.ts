// 路由级滚动位置缓存：按 pathname 保存/读取 window.scrollY
// 用于在页面间跳转（如 ProfilePage → 子页 → 返回）时恢复原来的滚动位置

const scrollCache = new Map<string, number>();

export function saveScrollPosition(key: string, y: number): void {
  scrollCache.set(key, y);
}

export function getScrollPosition(key: string): number {
  return scrollCache.get(key) ?? 0;
}

export function clearScrollCache(): void {
  scrollCache.clear();
}
