import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { toTouchstoneError } from '@kernel';
import type { JobQueue, JobRecord } from '@ports';
import type { InvokeFn } from './fs';

const DEFAULT_LIMIT = 20;

/** 任务记录由 Rust 侧生成 id 与时间；前端只负责把对象序列化成 JSON 字符串。 */
export function createTauriJobQueue(
  invoke: InvokeFn = tauriInvoke as unknown as InvokeFn,
): JobQueue {
  async function call<T>(command: string, args: Record<string, unknown>): Promise<T> {
    try {
      return (await invoke(command, args)) as T;
    } catch (error) {
      throw toTouchstoneError(error);
    }
  }

  return {
    enqueue({ kind, input }) {
      return call<JobRecord>('job_enqueue', { kind, inputJson: JSON.stringify(input) });
    },

    finish({ id, status, output, error }) {
      return call<JobRecord>('job_finish', {
        id,
        status,
        outputJson: output === undefined ? null : JSON.stringify(output),
        error: error ?? null,
      });
    },

    status(id) {
      return call<JobRecord | null>('job_status', { id });
    },

    list(limit) {
      return call<JobRecord[]>('job_list', { limit: limit ?? DEFAULT_LIMIT });
    },

    clear() {
      return call<number>('job_clear', {});
    },
  };
}
