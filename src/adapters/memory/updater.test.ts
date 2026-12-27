import { describe, expect, it } from 'vitest';
import { TouchstoneError } from '@kernel';
import { createMemoryUpdater, createUnavailableUpdater } from './updater';

describe('内存更新适配器', () => {
  it('按选项返回版本与更新信息并记录调用顺序', async () => {
    const updater = createMemoryUpdater({
      currentVersion: '0.5.0',
      update: {
        available: true,
        version: '0.6.0',
        notes: '说明',
        publishedAt: '2026-12-27T00:00:00Z',
      },
    });
    expect(await updater.currentVersion()).toBe('0.5.0');
    expect(await updater.check()).toMatchObject({ available: true, version: '0.6.0' });
    expect(updater.calls).toEqual(['currentVersion', 'check']);
  });

  it('支持延迟求值与默认无更新', async () => {
    const updater = createMemoryUpdater({ update: async () => ({ available: false }) });
    expect(await updater.check()).toEqual({ available: false });
    expect(await createMemoryUpdater().check()).toEqual({
      available: false,
      currentVersion: '0.0.0-memory',
    });
  });

  it('下载进度分段回调，可注入失败错误', async () => {
    const progress: number[] = [];
    const updater = createMemoryUpdater();
    await updater.downloadAndInstall((step) => progress.push(step.percent ?? 0));
    expect(progress).toEqual([25, 100]);
    const failing = createMemoryUpdater({ downloadError: new Error('disk full') });
    await expect(failing.downloadAndInstall(() => undefined)).rejects.toThrow('disk full');
  });

  it('回滚信息、回滚结果与不可用实现', async () => {
    const updater = createMemoryUpdater({
      rollbackInfo: { available: true, version: '0.4.0' },
    });
    expect(await updater.rollbackInfo()).toEqual({ available: true, version: '0.4.0' });
    expect(await updater.rollback()).toEqual({ rolledBack: true, version: '0.4.0' });
    await updater.relaunch();
    await updater.markReady();
    expect(updater.calls).toEqual(['rollbackInfo', 'rollback', 'relaunch', 'markReady']);

    const empty = createMemoryUpdater();
    await expect(empty.rollback()).rejects.toBeInstanceOf(TouchstoneError);

    const custom = createMemoryUpdater({
      rollbackInfo: { available: true, version: '0.4.0' },
      rollbackResult: { rolledBack: true, version: '0.4.1' },
    });
    expect(await custom.rollback()).toEqual({ rolledBack: true, version: '0.4.1' });
  });

  it('浏览器回退实现明确不可用', async () => {
    const unavailable = createUnavailableUpdater();
    expect(await unavailable.currentVersion()).toBe('0.0.0-web');
    expect(await unavailable.markReady()).toBeUndefined();
    expect(await unavailable.rollbackInfo()).toEqual({ available: false });
    expect(await unavailable.check()).toMatchObject({ available: false });
    await expect(unavailable.downloadAndInstall(() => undefined)).rejects.toMatchObject({
      code: 'STATE_INVALID',
    });
    await expect(unavailable.relaunch()).rejects.toMatchObject({ code: 'STATE_INVALID' });
    await expect(unavailable.rollback()).rejects.toMatchObject({ code: 'STATE_INVALID' });
  });
});
