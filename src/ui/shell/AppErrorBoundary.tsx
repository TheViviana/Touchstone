import { describeError, isErrorCode, redactHomePath } from '@kernel';
import { Component, type ErrorInfo, type ReactNode, useState } from 'react';

export interface AppErrorBoundaryProps {
  children: ReactNode;
  /** 导出诊断包：桌面端走 Rust diagnostics_export；浏览器预览未注入时可不传。 */
  onExportDiagnostics?: () => void | Promise<void>;
  /** 重新加载：默认 window.location.reload；测试可注入。 */
  onReload?: () => void;
}

interface AppErrorBoundaryState {
  error: Error | null;
}

/** 导出失败时给出可读且脱敏的原因，避免按钮静默失败。 */
function exportFailureText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return redactHomePath(message || '未知错误');
}

/** 崩溃降级 UI：顶层装配失败或子树渲染抛错时展示，避免白屏且给出诊断出口。 */
export function CrashFallback({
  error,
  onExportDiagnostics,
  onReload,
}: {
  error: Error;
  onExportDiagnostics?: () => void | Promise<void>;
  onReload?: () => void;
}) {
  const [exportBusy, setExportBusy] = useState(false);
  const [exportNotice, setExportNotice] = useState('');
  const reload = onReload ?? (() => window.location.reload());
  const rawCode = (error as { code?: unknown }).code;
  const code = typeof rawCode === 'string' && isErrorCode(rawCode) ? rawCode : null;
  const detail = redactHomePath(error.message);
  const message = code ? `${code} ｜ ${describeError(code).message}` : detail;

  async function exportDiagnostics(): Promise<void> {
    if (!onExportDiagnostics || exportBusy) return;
    setExportBusy(true);
    setExportNotice('正在导出诊断包…');
    try {
      await onExportDiagnostics();
      setExportNotice('已导出诊断包');
    } catch (error) {
      setExportNotice(`导出失败：${exportFailureText(error)}`);
    } finally {
      setExportBusy(false);
    }
  }

  return (
    <div className="app-crash-fallback" role="alert" data-testid="app-crash-fallback">
      <h1>应用遇到错误</h1>
      <p data-testid="app-crash-message">{message}</p>
      {detail && detail !== message ? (
        <p className="app-crash-detail" data-testid="app-crash-detail">
          {detail}
        </p>
      ) : null}
      <div className="app-crash-actions">
        {onExportDiagnostics ? (
          <button
            type="button"
            className="button"
            disabled={exportBusy}
            onClick={() => void exportDiagnostics()}
          >
            {exportBusy ? '正在导出…' : '导出诊断包'}
          </button>
        ) : null}
        <button type="button" className="button button--accent" onClick={reload}>
          重新加载
        </button>
      </div>
      {exportNotice ? (
        <p role="status" aria-live="polite" data-testid="app-crash-export">
          {exportNotice}
        </p>
      ) : null}
    </div>
  );
}

/** 顶层错误边界：捕获 App 子树渲染期抛错，退回 CrashFallback。 */
export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  override state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[AppErrorBoundary] 渲染错误：', error, info.componentStack);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (error) {
      return (
        <CrashFallback
          error={error}
          onExportDiagnostics={this.props.onExportDiagnostics}
          onReload={this.props.onReload}
        />
      );
    }
    return this.props.children;
  }
}
