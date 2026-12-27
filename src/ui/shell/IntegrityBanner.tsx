import type { IntegrityReport } from '@services';
import { ErrorBanner } from './ErrorBanner';
import { errorHelpHandler } from './error-help';

export interface IntegrityBannerError {
  code: string;
  message: string;
  detail?: string;
  onRetry?: () => void;
}

export interface IntegrityBannerProps {
  report: IntegrityReport;
  onRebuildDatabase?: () => void;
  onRebuildIndex?: () => void;
  onOpenMaintenance?: () => void;
  onExportDiagnostics?: () => void;
  busy?: boolean;
  bannerError?: IntegrityBannerError | null;
  /** 外链打开（查看帮助）；未注入时不渲染「查看帮助」按钮。 */
  onOpenExternal?: (url: string) => void;
}

/** 启动自检不一致时的持久顶部横幅（C3）：复用现有 error-banner / button class，不新增 CSS。 */
export function IntegrityBanner({
  report,
  onRebuildDatabase,
  onRebuildIndex,
  onOpenMaintenance,
  onExportDiagnostics,
  busy,
  bannerError,
  onOpenExternal,
}: IntegrityBannerProps) {
  return (
    <div className="error-banner" role="alert" data-testid="integrity-banner">
      <span className="error-banner__message" data-testid="integrity-summary">
        启动自检发现不一致：数据库 {report.notesInDb} 篇 · 磁盘 {report.filesOnDisk} 篇 · 索引{' '}
        {report.chunksInIndex} 篇；未入库 {report.unindexedFiles.length} 个 · 文件缺失{' '}
        {report.missingFiles.length} 个 · 过期索引块 {report.staleChunks.length} 个
      </span>
      {report.unindexedFiles.length > 0 && onRebuildDatabase ? (
        <button
          type="button"
          className="button button--ghost"
          data-testid="integrity-rebuild-db"
          disabled={busy}
          onClick={onRebuildDatabase}
        >
          重建数据库
        </button>
      ) : null}
      {report.staleChunks.length > 0 && onRebuildIndex ? (
        <button
          type="button"
          className="button button--ghost"
          data-testid="integrity-rebuild-index"
          disabled={busy}
          onClick={onRebuildIndex}
        >
          重建索引
        </button>
      ) : null}
      {bannerError ? (
        <ErrorBanner
          testId="integrity-error"
          code={bannerError.code}
          message={bannerError.message}
          detail={bannerError.detail}
          retryable={bannerError.onRetry !== undefined}
          onHelp={errorHelpHandler(bannerError.code, onOpenExternal)}
          {...(bannerError.onRetry ? { onRetry: bannerError.onRetry } : {})}
        />
      ) : null}
      {report.missingFiles.length > 0 ? (
        <>
          <span data-testid="integrity-missing-hint">
            文件缺失，可在 设置→诊断与维护→回收站与上一版本 找回
          </span>
          {onOpenMaintenance ? (
            <button
              type="button"
              className="button button--ghost"
              data-testid="integrity-open-maintenance"
              onClick={onOpenMaintenance}
            >
              打开诊断与维护
            </button>
          ) : null}
          {onExportDiagnostics ? (
            <button
              type="button"
              className="button button--ghost"
              data-testid="integrity-export-diagnostics"
              disabled={busy}
              onClick={onExportDiagnostics}
            >
              导出诊断包
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
