import type { JobKind, JobRecord } from '@kernel';

export type { JobKind, JobRecord, JobStatus } from '@kernel';

/**
 * 任务队列：建记录即 `running`，没有后台调度（`docs/adr/0009-job-queue.md`）。
 * 收尾只允许一次；`succeeded` 必带 `output`，`failed` 必带 `error`。
 */
export interface JobQueue {
  enqueue(input: { kind: JobKind; input: Record<string, unknown> }): Promise<JobRecord>;
  finish(input: {
    id: string;
    status: 'succeeded' | 'failed';
    output?: Record<string, unknown>;
    error?: string;
  }): Promise<JobRecord>;
  status(id: string): Promise<JobRecord | null>;
  /** `startedAt` 倒序，`limit` 默认 20、上限 100。 */
  list(limit?: number): Promise<JobRecord[]>;
  /**
   * 清理已收尾任务的历史记录（SQLite 行与 jsonl 日志）；仍在进行中的任务保留。
   * 返回实际删除的条数。启动时另有 30 天 / 200 条的自动清理，手动清理用于立即清空。
   */
  clear(): Promise<number>;
}
