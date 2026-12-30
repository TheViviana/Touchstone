import { TouchstoneError } from '@kernel';
import type { JobRecord } from '@kernel';
import type { Clock, IdGenerator, JobQueue } from '@ports';

export interface MemoryJobQueueOptions {
  clock?: Clock;
  ids?: IdGenerator;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function clampLimit(limit: number): number {
  if (!Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_LIMIT);
}

/** 浏览器预览与测试用的内存队列：语义与 Rust 适配器一致，时间与 id 由注入端口给。 */
export function createMemoryJobQueue(options: MemoryJobQueueOptions = {}): JobQueue {
  const clock = options.clock ?? { now: () => new Date().toISOString() };
  const ids = options.ids ?? { next: (prefix: string) => `${prefix}-${crypto.randomUUID()}` };
  const records = new Map<string, JobRecord>();

  return {
    async enqueue({ kind, input }) {
      const record: JobRecord = {
        id: ids.next('job'),
        kind,
        status: 'running',
        input,
        output: null,
        error: null,
        startedAt: clock.now(),
        finishedAt: null,
      };
      records.set(record.id, record);
      return record;
    },

    async finish({ id, status, output, error }) {
      const current = records.get(id);
      if (!current) throw new TouchstoneError('STATE_INVALID', `Job not found: ${id}`);
      if (current.status !== 'running') {
        throw new TouchstoneError('STATE_INVALID', `Job already finished: ${id}`);
      }
      if (status === 'succeeded' && !output) {
        throw new TouchstoneError('STATE_INVALID', `Successful completion requires output: ${id}`);
      }
      if (status === 'failed' && !error) {
        throw new TouchstoneError('STATE_INVALID', `Failed completion requires error: ${id}`);
      }
      const record: JobRecord = {
        ...current,
        status,
        output: output ?? null,
        error: error ?? null,
        finishedAt: clock.now(),
      };
      records.set(id, record);
      return record;
    },

    async status(id) {
      return records.get(id) ?? null;
    },

    async clear() {
      let removed = 0;
      for (const [id, record] of records) {
        if (record.status === 'running') continue;
        records.delete(id);
        removed += 1;
      }
      return removed;
    },

    async list(limit) {
      // 同一时刻建的任务靠插入顺序兜底：倒序后再稳定排序，保证最新建的在前。
      return [...records.values()]
        .reverse()
        .sort((left, right) => right.startedAt.localeCompare(left.startedAt))
        .slice(0, clampLimit(limit ?? DEFAULT_LIMIT));
    },
  };
}
