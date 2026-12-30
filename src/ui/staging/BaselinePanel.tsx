import { useEffect, useState } from 'react';
import type { Note } from '@kernel';
import type { BaselineReview, CleanService } from '@services';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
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
  const t = useT();
  const locale = useLocale();
  const [review, setReview] = useState<BaselineReview | null>(null);
  const [error, setError] = useState<ErrorDisplay | null>(null);
  const [busy, setBusy] = useState(false);
  const [baselineConfirmed, setBaselineConfirmed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setReview(null);
    setError(null);
    setBaselineConfirmed(false);
    cleaning
      .reviewBaseline(noteId)
      .then((next) => {
        if (!cancelled) setReview(next);
      })
      .catch((failure: unknown) => {
        if (!cancelled) {
          setError(errorDisplay(failure, t, 'staging.baseline.loadFailed', locale));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [cleaning, noteId, t, locale]);

  async function handleEnterReview() {
    setBusy(true);
    setError(null);
    try {
      const promoted = await cleaning.enterReview(noteId);
      onPromoted?.(promoted);
    } catch (failure) {
      setError(errorDisplay(failure, t, 'staging.baseline.enterReviewFailed', locale));
    } finally {
      setBusy(false);
    }
  }

  const report = review?.report ?? null;
  const blocked = report
    ? enterReviewBlocked(report, {
        baselineConfirmed,
        blockedHint: dirty ? t('staging.baseline.dirtyHint') : undefined,
        locale,
      })
    : '';

  return (
    <section className="baseline" aria-label={t('staging.baseline.aria')}>
      {error && (
        <ErrorBanner
          className="baseline-error"
          message={error.message}
          code={error.code}
          detail={error.detail}
        />
      )}
      {report ? (
        <>
          <details className="coverage-card" open>
            <summary className="coverage-card__summary">{t('staging.coverage.title')}</summary>
            <CoverageReportView
              report={report}
              busy={busy}
              baselineConfirmed={baselineConfirmed}
              onBaselineToggle={setBaselineConfirmed}
            />
          </details>
          <div className="staging-actions" aria-label={t('staging.actions.reviewAria')}>
            <button
              className="button button--accent"
              data-testid="enter-review"
              disabled={blocked !== '' || busy}
              onClick={() => void handleEnterReview()}
            >
              {t('staging.baseline.enterReview')}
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
          {t('staging.baseline.missing')}
        </p>
      )}
      {!review && !error && <p className="empty-hint">{t('staging.baseline.loading')}</p>}
    </section>
  );
}
