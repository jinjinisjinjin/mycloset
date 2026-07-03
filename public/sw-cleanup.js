/**
 * sw-cleanup.js — 页面加载时第一个执行的脚本
 * 强制注销所有 Service Worker 并清除其缓存
 */
(function () {
  if (!("serviceWorker" in navigator)) return;

  // 1. 注销所有 SW
  navigator.serviceWorker.getRegistrations().then(function (regs) {
    if (regs.length > 0) {
      console.log("[sw-cleanup] 发现 " + regs.length + " 个 Service Worker，正在注销...");
      regs.forEach(function (r) {
        r.unregister().then(function (ok) {
          console.log("[sw-cleanup] " + r.scope + " 注销" + (ok ? "成功" : "失败"));
        });
      });
    } else {
      console.log("[sw-cleanup] 无 Service Worker，跳过");
    }
  });

  // 2. 清除所有 SW 缓存
  if ("caches" in window) {
    caches.keys().then(function (names) {
      if (names.length > 0) {
        console.log("[sw-cleanup] 发现 " + names.length + " 个缓存，正在清除...");
        names.forEach(function (name) {
          caches.delete(name).then(function (ok) {
            console.log("[sw-cleanup] 缓存 " + name + " 清除" + (ok ? "成功" : "失败"));
          });
        });
      }
    });
  }

  // 3. 版本标记（帮助排查是不是旧 HTML 还在）
  console.log("[sw-cleanup] 版本: " + (document.querySelector('meta[name="build-time"]')?.getAttribute("content") || "unknown"));
})();
