import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { toTouchstoneError } from '@kernel';
import type { ProgramOutput, ProgramRunner } from '@ports';
import type { InvokeFn } from './fs';

/**
 * 外部维护进程适配器：统一走 Rust 的 `run_job`（阻塞线程 + 超时杀进程组），
 * 前端只送固定 argv 形状，不经 shell（`Prompt.md` 6.6 / 6.7）。
 */
export function createTauriProgramRunner(
  invoke: InvokeFn = tauriInvoke as unknown as InvokeFn,
): ProgramRunner {
  return {
    async run({ command, args, timeoutMs }) {
      try {
        return (await invoke('run_job', { command, args, timeoutMs })) as ProgramOutput;
      } catch (error) {
        throw toTouchstoneError(error);
      }
    },
  };
}
