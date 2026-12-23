import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { toTouchstoneError } from '@kernel';
import type { PublishLease, PublishLock } from '@ports';
import type { InvokeFn } from './fs';

/**
 * 陈旧阈值：单次重建上限 180s（`Prompt.md` 6.6），加预检、写盘与重载留足余量；
 * 超过 10 分钟未释放说明进程已经不在，Rust 侧会接管锁文件（R14）。
 */
export const PUBLISH_LOCK_STALE_MS = 10 * 60 * 1000;

/**
 * 发布锁适配器：独占创建、PID 与陈旧释放都在 Rust 侧完成（`fs_ops::acquire_publish_lock`），
 * 前端只负责获取租约与释放，不在 JS 里猜文件状态。
 */
export function createTauriPublishLock(
  invoke: InvokeFn = tauriInvoke as unknown as InvokeFn,
): PublishLock {
  async function call<T>(command: string, args: Record<string, unknown>): Promise<T> {
    try {
      return (await invoke(command, args)) as T;
    } catch (error) {
      throw toTouchstoneError(error);
    }
  }

  return {
    async acquire(): Promise<PublishLease> {
      const pid = await call<number>('publish_lock_acquire', { staleMs: PUBLISH_LOCK_STALE_MS });
      let released = false;
      return {
        async release() {
          if (released) return;
          released = true;
          await call<boolean>('publish_lock_release', { pid });
        },
      };
    },
  };
}
