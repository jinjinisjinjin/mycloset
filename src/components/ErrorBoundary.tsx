import { Component, ReactNode } from "react";
import { releaseStaleScrollLock } from "@/lib/scrollLock";
import { recordDiagnostic } from '@/lib/diagnostics';
import { createDiagnosticReport, saveDiagnosticReport } from '@/lib/diagnosticReport';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  exporting?: boolean;
  exportStatus?: string;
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
    const code = MODULE_LOAD_ERROR.test(error.message) ? 'PAGE_LOAD_FAILED' : 'PAGE_RENDER_FAILED';
    recordDiagnostic(code);
    if (import.meta.env.DEV) console.error("ErrorBoundary caught:", error, info);
    else console.error('页面显示异常', code);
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

  handleExport = async () => {
    if (this.state.exporting) return;
    this.setState({ exporting: true, exportStatus: '' });
    try {
      const saved = await saveDiagnosticReport(createDiagnosticReport());
      this.setState({ exportStatus: saved ? '排查信息已保存，可在反馈邮件中由你选择附带' : '已取消保存' });
    } catch { this.setState({ exportStatus: '排查信息未能保存，请重试' }); }
    finally { this.setState({ exporting: false }); }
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
          <button disabled={this.state.exporting} onClick={this.handleExport} className="mt-5 text-xs underline disabled:opacity-50">
            {this.state.exporting ? '保存中…' : '导出排查信息'}
          </button>
          {this.state.exportStatus && <p role="status" className="mt-3 text-xs">{this.state.exportStatus}</p>}
        </div>
      );
    }
    return this.props.children;
  }
}
