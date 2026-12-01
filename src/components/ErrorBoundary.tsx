import { Component, ReactNode } from "react";
import { releaseStaleScrollLock } from "@/lib/scrollLock";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

const MODULE_LOAD_ERROR = /Failed to fetch dynamically imported module|Importing a module script failed|Outdated Optimize Dep/i;
const MODULE_RELOAD_KEY = "mycloset:module-reload-attempted";

// 捕获任意页面渲染期错误，避免整页白屏，给出可重试的友好提示
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: unknown) {
    console.error("ErrorBoundary caught:", error, info);
    // 如果异常发生在模态框生命周期中，避免全局滚动锁永久残留。
    window.requestAnimationFrame(releaseStaleScrollLock);

    // Vite 热更新后旧标签页偶尔仍引用已经失效的依赖文件。此时仅重试 React
    // 不会更新资源地址，自动完整刷新一次才能恢复；标记用于阻止刷新循环。
    if (MODULE_LOAD_ERROR.test(error.message) && !sessionStorage.getItem(MODULE_RELOAD_KEY)) {
      sessionStorage.setItem(MODULE_RELOAD_KEY, "1");
      window.location.reload();
    }
  }

  handleRetry = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    // Changing only the hash leaves this boundary's error state mounted.
    // Reload the home route without clearing any account or wardrobe data.
    window.location.hash = "#/";
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[75vh] flex flex-col items-center justify-center px-6 text-center bg-[#F7F7F7]">
          <div className="text-4xl mb-3">😢</div>
          <h2 className="text-base font-semibold text-foreground mb-1">页面出了一点小问题</h2>
          <p className="text-xs text-muted-foreground mb-5 max-w-[260px]">
            界面渲染时发生错误，你可以重试，或返回首页继续使用。
          </p>
          <div className="flex gap-3">
            <button
              onClick={this.handleRetry}
              className="h-10 px-5 rounded-xl bg-primary text-white text-sm font-medium hover:bg-primary/90 transition-colors"
            >
              重试
            </button>
            <button
              onClick={this.handleGoHome}
              className="h-10 px-5 rounded-xl bg-neutral-100 text-sm font-medium text-muted-foreground hover:bg-neutral-200 transition-colors"
            >
              返回首页
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
