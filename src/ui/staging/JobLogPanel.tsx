import { toTouchstoneError } from '@kernel';
import type { JobQueue, JobRecord } from '@services';
import { useEffect, useState } from 'react';

export interface JobLogPanelProps {
  jobs: JobQueue;
  /** 上级在导入完成后递增；变化即重新拉取，避免界面自行猜测任务状态。 */
  refreshToken?: number;
}

const STATUS_LABEL: Record<JobRecord['status'], string> = {
  running: '进行中',
  succeeded: '已完成',
  failed: '失败',
};

const VISIBLE_LIMIT = 10;

/** 任务日志只读：记录由服务层写，界面只展示最近若干条与失败原因。 */
export function JobLogPanel({ jobs, refreshToken = 0 }: JobLogPanelProps) {
  const [records, setRecords] = useState<JobRecord[]>([]);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const loaded = await jobs.list(VISIBLE_LIMIT);
        if (cancelled) return;
        setRecords(loaded);
        setError('');
      } catch (failure) {
        if (!cancelled) setError(toTouchstoneError(failure).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jobs, refreshToken, tick]);

  return (
    <section className="job-log" aria-label="任务日志">
      <div className="job-log__head">
        <p className="column-title">任务 · 最近 {VISIBLE_LIMIT} 条</p>
        <button className="button" onClick={() => setTick((value) => value + 1)}>
          刷新
        </button>
      </div>
      {error !== '' && (
        <p className="error-banner job-log__error" role="alert">
          {error}
        </p>
      )}
      {records.length === 0 ? (
        <p className="empty-hint">还没有任务记录。</p>
      ) : (
        <ul className="job-log__list">
          {records.map((record) => (
            <li key={record.id} data-testid="job-row" className="job-log__item">
              <span className="job-log__meta">
                {record.startedAt} · {record.kind} · {STATUS_LABEL[record.status]}
              </span>
              {record.error !== null && <span className="job-log__reason">{record.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
