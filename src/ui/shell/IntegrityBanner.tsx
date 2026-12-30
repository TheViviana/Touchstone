import type { IntegrityReport } from '@services';
import { useT } from '../i18n/locale-context';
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
  const t = useT();
  return (
    <div className="error-banner" role="alert" data-testid="integrity-banner">
      <span className="error-banner__message" data-testid="integrity-summary">
        {t('shell.integrity.summary', {
          notesInDb: report.notesInDb,
          filesOnDisk: report.filesOnDisk,
          chunksInIndex: report.chunksInIndex,
          unindexed: report.unindexedFiles.length,
          missing: report.missingFiles.length,
          stale: report.staleChunks.length,
        })}
      </span>
      {report.unindexedFiles.length > 0 && onRebuildDatabase ? (
        <button
          type="button"
          className="button button--ghost"
          data-testid="integrity-rebuild-db"
          disabled={busy}
          onClick={onRebuildDatabase}
        >
          {t('shell.integrity.rebuildDatabase')}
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
          {t('shell.integrity.rebuildIndex')}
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
          <span data-testid="integrity-missing-hint">{t('shell.integrity.missingHint')}</span>
          {onOpenMaintenance ? (
            <button
              type="button"
              className="button button--ghost"
              data-testid="integrity-open-maintenance"
              onClick={onOpenMaintenance}
            >
              {t('shell.integrity.openMaintenance')}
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
              {t('shell.action.exportDiagnostics')}
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
