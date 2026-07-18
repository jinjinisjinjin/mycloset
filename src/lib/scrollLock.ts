const OPEN_MODAL_SELECTOR = [
  '[role="dialog"][data-state="open"]',
  '[role="alertdialog"][data-state="open"]',
  '[data-vaul-drawer][data-state="open"]',
].join(",");

/**
 * Radix/RemoveScroll 会在模态框打开时锁定 body。开发热更新、渲染异常或
 * 异常路由跳转可能让组件来不及执行卸载清理，导致之后所有页面都无法滚动。
 * 这里只回收“页面上已经没有打开模态框”的遗留锁，不干扰正常弹窗。
 */
export function releaseStaleScrollLock() {
  if (typeof document === "undefined") return;
  if (document.querySelector(OPEN_MODAL_SELECTOR)) return;

  const body = document.body;
  if (!body) return;

  const hasRadixLock = body.hasAttribute("data-scroll-locked");
  const hasInlineLock = body.style.overflow === "hidden";
  if (!hasRadixLock && !hasInlineLock && body.style.pointerEvents !== "none") return;

  body.removeAttribute("data-scroll-locked");
  body.style.removeProperty("overflow");
  body.style.removeProperty("padding-right");
  body.style.removeProperty("margin-right");
  body.style.removeProperty("pointer-events");
}
