/** 任务类型：导入、索引重建、发布、翻译、全景，与 `Prompt.md` 8.3/8.4/8.5 的交付项一一对应。 */
export const JOB_KINDS = ['import', 'rebuild', 'publish', 'translate', 'panorama'] as const;

export type JobKind = (typeof JOB_KINDS)[number];

/** 没有 `queued`：`enqueue` 建记录即执行，见 `docs/adr/0009-job-queue.md`。 */
export const JOB_STATUSES = ['running', 'succeeded', 'failed'] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export interface JobRecord {
  id: string;
  kind: JobKind;
  status: JobStatus;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

const KIND_SET: ReadonlySet<string> = new Set(JOB_KINDS);
const STATUS_SET: ReadonlySet<string> = new Set(JOB_STATUSES);

export function isJobKind(value: unknown): value is JobKind {
  return typeof value === 'string' && KIND_SET.has(value);
}

export function isJobStatus(value: unknown): value is JobStatus {
  return typeof value === 'string' && STATUS_SET.has(value);
}
