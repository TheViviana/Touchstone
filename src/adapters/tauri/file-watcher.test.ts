import { afterEach, expect, test, vi } from 'vitest';
import type { FsPort } from './fs';
import { createTauriFileWatcher } from './file-watcher';

afterEach(() => {
  vi.useRealTimers();
});

test('内容哈希变化时触发回调，停止后不再触发', async () => {
  vi.useFakeTimers();
  let hash = 'a';
  const fs = { hashFile: vi.fn(async () => hash) } as unknown as FsPort;
  const watcher = createTauriFileWatcher({ fs, intervalMs: 100 });
  const onChange = vi.fn();

  const stop = await watcher.watch('n1', onChange);
  expect(fs.hashFile).toHaveBeenCalledWith('library/n1.md');

  await vi.advanceTimersByTimeAsync(100);
  expect(onChange).not.toHaveBeenCalled();

  hash = 'b';
  await vi.advanceTimersByTimeAsync(100);
  expect(onChange).toHaveBeenCalledTimes(1);

  await vi.advanceTimersByTimeAsync(100);
  expect(onChange).toHaveBeenCalledTimes(1);

  stop();
  hash = 'c';
  await vi.advanceTimersByTimeAsync(200);
  expect(onChange).toHaveBeenCalledTimes(1);
});

test('REG-017 默认轮询间隔为 1500ms', async () => {
  vi.useFakeTimers();
  let hash = 'a';
  const fs = { hashFile: vi.fn(async () => hash) } as unknown as FsPort;
  const watcher = createTauriFileWatcher({ fs });
  const onChange = vi.fn();

  const stop = await watcher.watch('n1', onChange);
  hash = 'b';
  await vi.advanceTimersByTimeAsync(1499);
  expect(onChange).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(1);
  expect(onChange).toHaveBeenCalledTimes(1);
  stop();
});

test('上一次哈希读取未完成时跳过本轮轮询，不并发触发回调', async () => {
  vi.useFakeTimers();
  let calls = 0;
  const pending: { release: ((value: string) => void) | null } = { release: null };
  const fs = {
    hashFile: vi.fn(async () => {
      calls += 1;
      if (calls === 1) return 'a';
      return new Promise<string>((resolve) => {
        pending.release = resolve;
      });
    }),
  } as unknown as FsPort;
  const watcher = createTauriFileWatcher({ fs, intervalMs: 100 });
  const onChange = vi.fn();

  const stop = await watcher.watch('n1', onChange);
  await vi.advanceTimersByTimeAsync(100);
  await vi.advanceTimersByTimeAsync(100);
  expect(fs.hashFile).toHaveBeenCalledTimes(2);

  pending.release?.('b');
  await vi.advanceTimersByTimeAsync(0);
  expect(onChange).toHaveBeenCalledTimes(1);
  stop();
});

test('哈希读取失败时保持基线且不抛错', async () => {
  vi.useFakeTimers();
  const fs = {
    hashFile: vi.fn().mockRejectedValueOnce(new Error('missing')).mockResolvedValue('stable'),
  } as unknown as FsPort;
  const watcher = createTauriFileWatcher({ fs, intervalMs: 50 });
  const onChange = vi.fn();

  const stop = await watcher.watch('n1', onChange);
  await vi.advanceTimersByTimeAsync(100);
  expect(onChange).not.toHaveBeenCalled();
  stop();
});
