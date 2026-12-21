import { useEffect, useState } from 'react';
import type { Note } from '@kernel';
import { toTouchstoneError } from '@kernel';
import type { BaselineReview, CleanService } from '@services';
import { CoverageReportView } from './CoverageReport';

export interface BaselinePanelProps {
  cleaning: CleanService;
  noteId: string;
  /** 有未保存修改时不允许进入审核：基线是磁盘状态，不能拿编辑中的内容冒充。 */
  dirty: boolean;
  onPromoted?(note: Note): void;
}

/**
 * 手写笔记的保真基线面板：显示 `origin=manual` 的报告，用户勾选核对后才能进入审核。
 * 报告由服务回读，界面不猜"应该通过"。
 */
export function BaselinePanel({ cleaning, noteId, dirty, onPromoted }: BaselinePanelProps) {
  const [review, setReview] = useState<BaselineReview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setReview(null);
    setError('');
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

  return (
    <section className="baseline" aria-label="手写保真基线">
      <p className="column-title">手写保真基线</p>
      {error !== '' && (
        <p className="error-banner baseline-error" role="alert">
          {error}
        </p>
      )}
      {review?.report ? (
        <CoverageReportView
          report={review.report}
          busy={busy}
          blockedHint={dirty ? '有未保存修改，先保存再进入审核' : undefined}
          onEnterReview={() => void handleEnterReview()}
        />
      ) : null}
      {review && !review.report && (
        <p className="empty-hint" data-testid="baseline-missing">
          该笔记还没有保真基线，无法进入审核。
        </p>
      )}
      {!review && error === '' && <p className="empty-hint">正在读取保真基线…</p>}
    </section>
  );
}
