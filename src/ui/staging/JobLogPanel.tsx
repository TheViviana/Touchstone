import type { MessageKey } from '@kernel';
import type { JobQueue, JobRecord } from '@services';
import { useEffect, useState } from 'react';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';

export interface JobLogPanelProps {
  jobs: JobQueue;
  /** 上级在导入完成后递增；变化即重新拉取，避免界面自行猜测任务状态。 */
  refreshToken?: number;
}

const STATUS_KEYS: Record<JobRecord['status'], MessageKey> = {
  running: 'staging.job.status.running',
  succeeded: 'staging.job.status.succeeded',
  failed: 'staging.job.status.failed',
};

/** 运行中的任务不能清理，按钮只在存在已收尾记录时可用。 */
function hasFinished(records: readonly JobRecord[]): boolean {
  return records.some((record) => record.status !== 'running');
}

const VISIBLE_LIMIT = 10;

/** 任务日志只读：记录由服务层写，界面只展示最近若干条与失败原因。 */
export function JobLogPanel({ jobs, refreshToken = 0 }: JobLogPanelProps) {
  const t = useT();
  const locale = useLocale();
  const [records, setRecords] = useState<JobRecord[]>([]);
  const [error, setError] = useState<ErrorDisplay | null>(null);
  const [tick, setTick] = useState(0);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const loaded = await jobs.list(VISIBLE_LIMIT);
        if (cancelled) return;
        setRecords(loaded);
        setError(null);
      } catch (failure) {
        if (!cancelled) {
          setError(errorDisplay(failure, t, 'staging.job.loadFailed', locale));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jobs, refreshToken, tick, t, locale]);

  async function clearHistory() {
    setClearing(true);
    try {
      await jobs.clear();
      // 清空是硬删除：先立即抹掉当前列表，再重新拉取确认没有残留。
      setRecords([]);
      setError(null);
      setTick((value) => value + 1);
    } catch (failure) {
      setError(errorDisplay(failure, t, 'staging.job.clearFailed', locale));
    } finally {
      setClearing(false);
    }
  }

  return (
    <section className="job-log" aria-label={t('staging.job.aria')}>
      <div className="job-log__head">
        <p className="column-title">{t('staging.job.title', { limit: VISIBLE_LIMIT })}</p>
        <div className="job-log__actions">
          <button className="button" onClick={() => setTick((value) => value + 1)}>
            {t('common.refresh')}
          </button>
          <button
            className="button"
            disabled={clearing || !hasFinished(records)}
            onClick={() => void clearHistory()}
          >
            {t('staging.job.clear')}
          </button>
        </div>
      </div>
      {error && (
        <ErrorBanner
          className="job-log__error"
          message={error.message}
          code={error.code}
          detail={error.detail}
        />
      )}
      {records.length === 0 ? (
        <p className="empty-hint">{t('staging.job.empty')}</p>
      ) : (
        <ul className="job-log__list">
          {records.map((record) => (
            <li key={record.id} data-testid="job-row" className="job-log__item">
              <span className="job-log__meta">
                {record.startedAt} · {record.kind} · {t(STATUS_KEYS[record.status])}
              </span>
              {record.error !== null && <span className="job-log__reason">{record.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
