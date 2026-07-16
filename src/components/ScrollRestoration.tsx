import { useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { saveScrollPosition, getScrollPosition } from "@/lib/scrollCache";

// 路由切换时：把离开页面的滚动位置存进 scrollCache，并恢复目标页面的滚动位置
// 这样从子页返回（如 ProfilePage → 编辑资料 → 返回）时，滚动位置保持不动
export default function ScrollRestoration() {
  const { pathname } = useLocation();
  const prevPath = useRef(pathname);

  useLayoutEffect(() => {
    const prev = prevPath.current;
    if (prev !== pathname) {
      // 离开旧页面：保存其当前滚动位置
      saveScrollPosition(prev, window.scrollY);
    }
    // 进入新页面：恢复到缓存位置（首次访问为 0）
    const y = getScrollPosition(pathname);
    window.scrollTo(0, y);
    prevPath.current = pathname;
  }, [pathname]);

  return null;
}
