import { TouchstoneError } from '@kernel';
import type { PublishLease, PublishLock } from '@ports';

/**
 * 浏览器预览与测试用的内存发布锁：语义与 Rust 适配器一致（已被占用抛 STATE_INVALID），
 * 但不落盘、不做陈旧接管——单页应用天然只有一个写者。
 */
export function createMemoryPublishLock(): PublishLock {
  let held = false;

  return {
    async acquire(): Promise<PublishLease> {
      if (held) {
        throw new TouchstoneError(
          'STATE_INVALID',
          'Publish lock is already held; wait for the current publish to finish and retry',
        );
      }
      held = true;
      let released = false;
      return {
        async release() {
          if (released) return;
          released = true;
          held = false;
        },
      };
    },
  };
}
