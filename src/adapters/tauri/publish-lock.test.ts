import { expect, test, vi } from 'vitest';
import { createTauriPublishLock, PUBLISH_LOCK_STALE_MS } from './publish-lock';

test('获取锁带陈旧阈值，释放只调一次且带 PID', async () => {
  const invoke = vi.fn().mockResolvedValueOnce(4321).mockResolvedValueOnce(true);
  const lock = createTauriPublishLock(invoke);

  const lease = await lock.acquire();
  await lease.release();
  await lease.release();

  expect(invoke).toHaveBeenNthCalledWith(1, 'publish_lock_acquire', {
    staleMs: PUBLISH_LOCK_STALE_MS,
  });
  expect(invoke).toHaveBeenNthCalledWith(2, 'publish_lock_release', { pid: 4321 });
  expect(invoke).toHaveBeenCalledTimes(2);
});

test('锁被占用时把 Rust 错误映射为 STATE_INVALID', async () => {
  const lock = createTauriPublishLock(async () => {
    throw { code: 'STATE_INVALID', message: '发布锁已被占用' };
  });

  await expect(lock.acquire()).rejects.toMatchObject({ code: 'STATE_INVALID' });
});
