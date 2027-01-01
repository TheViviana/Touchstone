import type { IntegrityReport, TrashEntry } from '@services';
import { useState } from 'react';
import { useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import type { BannerError } from './diagnostics-utils';
import { formatLocalTime } from './diagnostics-utils';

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
  clearing: boolean;
  canClear: boolean;
  message: string;
  error: BannerError | null;
  helpFor(code: string): (() => void) | undefined;
  onRefresh(): void;
  onRestore(id: string): void;
  onClear(): void;
}

/** 回收站与上一版本区块：刷新、一键清空、错误/结果提示与最多 10 条可恢复条目。 */
export function DiagnosticsTrash({
  entries,
  loading,
  restoringId,
  clearing,
  canClear,
  message,
  error,
  helpFor,
  onRefresh,
  onRestore,
  onClear,
}: DiagnosticsTrashProps) {
  const t = useT();
  const [confirmingClear, setConfirmingClear] = useState(false);
  const clearDisabled =
    loading || clearing || restoringId !== '' || entries.length === 0 || !canClear;

  function handleClear(): void {
    if (!confirmingClear) {
      setConfirmingClear(true);
      return;
    }
    setConfirmingClear(false);
    onClear();
  }

  return (
    <section className="settings-card" data-testid="trash-card" data-search-anchor="card-trash">
      <div className="settings-card__head settings-diagnostics__head">
        <div>
          <h3 className="settings-card__title">{t('settings.diagnostics.trash.title')}</h3>
          <p className="settings-card__desc">{t('settings.diagnostics.trash.desc')}</p>
        </div>
        <button
          type="button"
          className="button button--ghost settings-diagnostics__rebuild"
          data-testid="trash-refresh"
          disabled={loading || clearing}
          onClick={onRefresh}
        >
          {loading
            ? t('settings.diagnostics.panel.loading')
            : t('settings.diagnostics.trash.refresh')}
        </button>
      </div>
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
                {entry.originalPath} · {formatLocalTime(entry.savedAt)}
              </span>
              <button
                type="button"
                className="button button--ghost"
                data-testid={`trash-restore-${entry.id}`}
                disabled={restoringId === entry.id || clearing}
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
      <div className="settings-diagnostics__danger">
        <p className="settings-hint">{t('settings.diagnostics.trash.clearHint')}</p>
        <div className="settings-inline-actions">
          <button
            type="button"
            className={`button ${confirmingClear ? 'button--danger' : 'button--ghost'}`}
            data-testid="trash-clear"
            disabled={clearDisabled}
            onClick={handleClear}
          >
            {clearing
              ? t('settings.diagnostics.trash.clearing')
              : confirmingClear
                ? t('settings.diagnostics.trash.confirmClear')
                : t('settings.diagnostics.trash.clear')}
          </button>
          {confirmingClear && !clearDisabled ? (
            <button
              type="button"
              className="button button--ghost"
              data-testid="trash-clear-cancel"
              onClick={() => setConfirmingClear(false)}
            >
              {t('settings.diagnostics.trash.cancel')}
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
