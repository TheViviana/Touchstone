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
}
