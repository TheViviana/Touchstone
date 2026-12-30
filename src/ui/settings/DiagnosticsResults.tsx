import type { IntegrityReport, TrashEntry } from '@services';
import { ErrorBanner } from '../shell/ErrorBanner';
import type { BannerError } from './diagnostics-utils';

export interface IntegrityReportViewProps {
  report: IntegrityReport;
}

/** 完整性检查报告：数据库/磁盘/索引计数与缺失、未入索引、过期块列表（每类最多 10 条）。 */
export function IntegrityReportView({ report: integrity }: IntegrityReportViewProps) {
  return (
    <div className="settings-diagnostics__result" data-testid="integrity-report" role="status">
      <p>
        数据库 {integrity.notesInDb} 篇 · 磁盘 {integrity.filesOnDisk} 篇 · 索引{' '}
        {integrity.chunksInIndex} 篇
      </p>
      {integrity.missingFiles.length === 0 &&
      integrity.unindexedFiles.length === 0 &&
      integrity.staleChunks.length === 0 ? (
        <p data-testid="integrity-clean">未发现不一致。</p>
      ) : null}
      {integrity.missingFiles.length > 0 ? (
        <div>
          <p>数据库有但磁盘缺失（{integrity.missingFiles.length}）：</p>
          <ul className="settings-diagnostics__list" data-testid="integrity-missing">
            {integrity.missingFiles.slice(0, 10).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {integrity.unindexedFiles.length > 0 ? (
        <div>
          <p>磁盘有但数据库缺失（{integrity.unindexedFiles.length}）：</p>
          <ul className="settings-diagnostics__list" data-testid="integrity-unindexed">
            {integrity.unindexedFiles.slice(0, 10).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {integrity.staleChunks.length > 0 ? (
        <div>
          <p>索引中的过期块（{integrity.staleChunks.length}）：</p>
          <ul className="settings-diagnostics__list" data-testid="integrity-stale">
            {integrity.staleChunks.slice(0, 10).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {integrity.truncated ? (
        <p data-testid="integrity-truncated">清单已截断，每类最多显示 10 条。</p>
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
  return (
    <>
      <p className="settings-card__title">回收站与上一版本</p>
      <button
        type="button"
        className="button button--ghost settings-diagnostics__rebuild"
        data-testid="trash-refresh"
        disabled={loading}
        onClick={onRefresh}
      >
        {loading ? '读取中…' : '刷新回收站'}
      </button>
      {error ? (
        <ErrorBanner
          testId="trash-error"
          code={error.code}
          message="回收站操作失败"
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
          回收站暂无备份。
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
                {restoringId === entry.id ? '恢复中…' : '恢复'}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
