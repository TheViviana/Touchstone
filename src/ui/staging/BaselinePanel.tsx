import { useEffect, useState } from 'react';
import type { Note } from '@kernel';
import { toTouchstoneError } from '@kernel';
import type { BaselineReview, CleanService } from '@services';
import { CoverageReportView, enterReviewBlocked } from './CoverageReport';

export interface BaselinePanelProps {
  cleaning: CleanService;
  noteId: string;
  /** 有未保存修改时不允许进入审核：基线是磁盘状态，不能拿编辑中的内容冒充。 */
  dirty: boolean;
  onPromoted?(note: Note): void;
}

/**
 * 手写笔记的保真基线面板：显示 `origin=manual` 的报告，用户勾选核对后才能进入审核。
 * 报告由服务回读，界面不猜"应该通过"；按钮与报告分开放，报告变长也不会把按钮推走。
 */
export function BaselinePanel({ cleaning, noteId, dirty, onPromoted }: BaselinePanelProps) {
  const [review, setReview] = useState<BaselineReview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [baselineConfirmed, setBaselineConfirmed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setReview(null);
    setError('');
    setBaselineConfirmed(false);
    cleaning
      .reviewBaseline(noteId)
      .then((next) => {
        if (!cancelled) setReview(next);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(toTouchstoneError(failure).message);
      });
    return () => {
      cancelled = true;
    };
  }, [cleaning, noteId]);

  async function handleEnterReview() {
    setBusy(true);
    setError('');
    try {
      const promoted = await cleaning.enterReview(noteId);
      onPromoted?.(promoted);
    } catch (failure) {
      setError(toTouchstoneError(failure).message);
    } finally {
      setBusy(false);
    }
  }

  const report = review?.report ?? null;
  const blocked = report
    ? enterReviewBlocked(report, {
        baselineConfirmed,
        blockedHint: dirty ? '有未保存修改，先保存再进入审核' : undefined,
      })
    : '';

  return (
    <section className="baseline" aria-label="手写保真基线">
      {error !== '' && (
        <p className="error-banner baseline-error" role="alert">
          {error}
        </p>
      )}
      {report ? (
        <>
          <details className="coverage-card" open>
            <summary className="coverage-card__summary">覆盖报告</summary>
            <CoverageReportView
              report={report}
              busy={busy}
              baselineConfirmed={baselineConfirmed}
              onBaselineToggle={setBaselineConfirmed}
            />
          </details>
          <div className="staging-actions" aria-label="审核操作">
            <button
              className="button button--accent"
              data-testid="enter-review"
              disabled={blocked !== '' || busy}
              onClick={() => void handleEnterReview()}
            >
              进入审核
            </button>
          </div>
          {blocked !== '' && (
            <p className="staging-blocked" data-testid="enter-review-blocked" role="status">
              {blocked}
            </p>
          )}
        </>
      ) : null}
      {review && !report && (
        <p className="empty-hint" data-testid="baseline-missing">
          该笔记还没有保真基线，无法进入审核。
        </p>
      )}
      {!review && error === '' && <p className="empty-hint">正在读取保真基线…</p>}
    </section>
  );
}
