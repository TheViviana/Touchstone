import type { IntegrityReport, TrashEntry } from '@services';
import { useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import type { BannerError } from './diagnostics-utils';

export interface IntegrityReportViewProps {
  report: IntegrityReport;
}

/** 完整性检查报告：数据库/磁盘/索引计数与缺失、未入索引、过期块列表（每类最多 10 条）。 */
export function IntegrityReportView({ report: integrity }: IntegrityReportViewProps) {
  const t = useT();
  return (
    <div className="settings-diagnostics__result" data-testid="integrity-report" role="status">
      <p>
        {t('settings.diagnostics.integrity.counts', {
          notes: integrity.notesInDb,
          files: integrity.filesOnDisk,
          chunks: integrity.chunksInIndex,
        })}
      </p>
      {integrity.missingFiles.length === 0 &&
      integrity.unindexedFiles.length === 0 &&
      integrity.staleChunks.length === 0 ? (
        <p data-testid="integrity-clean">{t('settings.diagnostics.integrity.clean')}</p>
      ) : null}
      {integrity.missingFiles.length > 0 ? (
        <div>
          <p>
            {t('settings.diagnostics.integrity.missing', { count: integrity.missingFiles.length })}
          </p>
          <ul className="settings-diagnostics__list" data-testid="integrity-missing">
            {integrity.missingFiles.slice(0, 10).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {integrity.unindexedFiles.length > 0 ? (
        <div>
          <p>
            {t('settings.diagnostics.integrity.unindexed', {
              count: integrity.unindexedFiles.length,
            })}
          </p>
          <ul className="settings-diagnostics__list" data-testid="integrity-unindexed">
            {integrity.unindexedFiles.slice(0, 10).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {integrity.staleChunks.length > 0 ? (
        <div>
          <p>
            {t('settings.diagnostics.integrity.stale', { count: integrity.staleChunks.length })}
          </p>
          <ul className="settings-diagnostics__list" data-testid="integrity-stale">
            {integrity.staleChunks.slice(0, 10).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {integrity.truncated ? (
        <p data-testid="integrity-truncated">{t('settings.diagnostics.integrity.truncated')}</p>
      ) : null}
    </div>
  );
}

export interface DiagnosticsTrashProps {
  entries: readonly TrashEntry[];
  loading: boolean;
  restoringId: string;
  message: string;
  error: BannerError | null;
  helpFor(code: string): (() => void) | undefined;
  onRefresh(): void;
  onRestore(id: string): void;
}

/** 回收站与上一版本区块：刷新、错误/结果提示与最多 10 条可恢复条目。 */
export function DiagnosticsTrash({
  entries,
  loading,
  restoringId,
  message,
  error,
  helpFor,
  onRefresh,
  onRestore,
}: DiagnosticsTrashProps) {
  const t = useT();
  return (
    <>
      <p className="settings-card__title">{t('settings.diagnostics.trash.title')}</p>
      <button
        type="button"
        className="button button--ghost settings-diagnostics__rebuild"
        data-testid="trash-refresh"
        disabled={loading}
        onClick={onRefresh}
      >
        {loading
          ? t('settings.diagnostics.panel.loading')
          : t('settings.diagnostics.trash.refresh')}
      </button>
      {error ? (
        <ErrorBanner
          testId="trash-error"
          code={error.code}
          message={error.message ?? ''}
          detail={error.detail}
          onHelp={helpFor(error.code)}
        />
      ) : null}
      {message ? (
        <p className="settings-diagnostics__line" data-testid="trash-message" role="status">
          {message}
        </p>
      ) : null}
      {entries.length === 0 && !loading ? (
        <p className="settings-diagnostics__line" data-testid="trash-empty">
          {t('settings.diagnostics.trash.empty')}
        </p>
      ) : null}
      {entries.length > 0 ? (
        <ul className="settings-diagnostics__list" data-testid="trash-list">
          {entries.slice(0, 10).map((entry) => (
            <li key={entry.id} className="settings-diagnostics__item" data-testid="trash-item">
              <span>
                {entry.originalPath} · {entry.savedAt}
              </span>
              <button
                type="button"
                className="button button--ghost"
                data-testid={`trash-restore-${entry.id}`}
                disabled={restoringId === entry.id}
                onClick={() => onRestore(entry.id)}
              >
                {restoringId === entry.id
                  ? t('settings.diagnostics.panel.restoring')
                  : t('settings.diagnostics.panel.restore')}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
