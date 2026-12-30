import { describe, expect, it } from 'vitest';
import { TouchstoneError } from '@kernel';
import { createMemoryUpdater } from '../adapters/memory/updater';
import { createUpdaterService, mapUpdaterError } from './updater-service';

function makeService(options: Parameters<typeof createMemoryUpdater>[0] = {}, startup = false) {
  const port = createMemoryUpdater(options);
  const service = createUpdaterService({
    port,
    startupCheck: { get: () => startup },
  });
  return { port, service };
}

describe('更新服务', () => {
  it('有更新：检查返回版本与说明，不自动下载、不自动重启', async () => {
    const { port, service } = makeService({
      currentVersion: '0.5.0',
      update: {
        available: true,
        version: '0.6.0',
        notes: '修复若干问题',
        publishedAt: '2026-12-27T00:00:00Z',
      },
    });
    expect(await service.currentVersion()).toBe('0.5.0');
    const info = await service.check();
    expect(info).toMatchObject({ available: true, version: '0.6.0', notes: '修复若干问题' });
    expect(port.calls).toEqual(['currentVersion', 'check']);
  });

  it('无更新：返回 available=false，此时调用 download 给出可读错误', async () => {
    const { service } = makeService({ update: { available: false } });
    expect(await service.check()).toEqual({ available: false });
    await expect(service.download()).rejects.toMatchObject({
      code: 'STATE_INVALID',
      message: 'Already up to date; nothing to download',
    });
  });

  it('下载安装：进度回调透传，完成后不 relaunch；用户点重启才调用 relaunch', async () => {
    const { port, service } = makeService({ update: { available: true, version: '0.6.0' } });
    await service.check();
    const seen: Array<number | undefined> = [];
    await service.download((progress) => seen.push(progress.percent));
    expect(seen).toEqual([25, 100]);
    expect(port.calls).not.toContain('relaunch');
    await service.relaunch();
    expect(port.calls).toContain('relaunch');
  });

  it('下载失败映射为可读错误并保留重试可能', async () => {
    const { service } = makeService({
      update: { available: true, version: '0.6.0' },
      downloadError: new Error('network timeout'),
    });
    await service.check();
    const failure = await service.download().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(TouchstoneError);
    expect((failure as TouchstoneError).code).toBe('HTTP_TRANSPORT');
    expect((failure as TouchstoneError).message).toContain('unable to reach the update service');
    expect((failure as TouchstoneError).retryable).toBe(true);
  });

  it('错误映射覆盖网络/签名/磁盘/权限与兜底', () => {
    expect(mapUpdaterError(new Error('offline'), 'check').code).toBe('HTTP_TRANSPORT');
    expect(mapUpdaterError(new Error('signature verify failed'), 'download').message).toContain(
      'signature verification failed',
    );
    expect(mapUpdaterError(new Error('ENOSPC no space'), 'download').code).toBe('DISK_FULL');
    expect(mapUpdaterError(new Error('permission denied write'), 'download').code).toBe(
      'FILE_READ_ONLY',
    );
    const fallback = mapUpdaterError(new Error('未知错误'), 'download');
    expect(fallback.message).toContain('Update download failed');
    expect(fallback.message).toContain('未知错误');
    const passthrough = new TouchstoneError('STATE_INVALID', '原样错误');
    expect(mapUpdaterError(passthrough, 'check')).toBe(passthrough);
    expect(mapUpdaterError('not-error', 'relaunch').message).toContain('Failed to restart the app');
    expect(mapUpdaterError(new Error('x'), 'rollback').code).toBe('FILE_READ_ONLY');
    expect(mapUpdaterError(new Error('x'), 'rollback').message).toContain(
      'Failed to roll back to the previous version',
    );
    expect(mapUpdaterError(new Error('x'), 'info').message).toContain('Update check failed');
  });

  it('启动检查默认关闭：关闭时不发网络请求；开启时检查且静默吞掉失败', async () => {
    const off = makeService({ update: { available: true, version: '0.6.0' } }, false);
    expect(off.service.startupCheckEnabled()).toBe(false);
    expect(await off.service.checkOnStartup()).toBeNull();
    expect(off.port.calls).toEqual([]);

    const on = makeService({ update: { available: true, version: '0.6.0' } }, true);
    expect(on.service.startupCheckEnabled()).toBe(true);
    expect(await on.service.checkOnStartup()).toMatchObject({ available: true, version: '0.6.0' });
    expect(on.port.calls).toEqual(['check']);

    const failing = makeService(
      {
        update: async () => {
          throw new Error('offline');
        },
      },
      true,
    );
    await expect(failing.service.checkOnStartup()).resolves.toBeNull();
  });

  it('回滚信息与回滚错误映射；markReady/currentVersion 异常可读', async () => {
    const { service } = makeService({ rollbackInfo: { available: true, version: '0.4.0' } });
    expect(await service.rollbackInfo()).toEqual({ available: true, version: '0.4.0' });
    expect(await service.rollback()).toEqual({ rolledBack: true, version: '0.4.0' });

    const failing = makeService({ rollbackError: new Error('permission denied') });
    await expect(failing.service.rollback()).rejects.toMatchObject({ code: 'FILE_READ_ONLY' });

    const brokenPort = createMemoryUpdater();
    const brokenService = createUpdaterService({
      port: {
        ...brokenPort,
        currentVersion: async () => {
          throw new Error('state broken');
        },
        markReady: async () => {
          throw new Error('mark broken');
        },
        rollbackInfo: async () => {
          throw new Error('info broken');
        },
      },
      startupCheck: { get: () => false },
    });
    await expect(brokenService.currentVersion()).rejects.toBeInstanceOf(TouchstoneError);
    await expect(brokenService.markReady()).rejects.toBeInstanceOf(TouchstoneError);
    await expect(brokenService.rollbackInfo()).rejects.toBeInstanceOf(TouchstoneError);
    await expect(brokenService.relaunch()).resolves.toBeUndefined();
  });

  it('未检查前允许直接下载，下载失败按阶段映射', async () => {
    const { service } = makeService({
      downloadError: new TouchstoneError('INVALID_INPUT', '更新包签名校验失败'),
    });
    await expect(service.download()).rejects.toMatchObject({
      code: 'INVALID_INPUT',
      message: '更新包签名校验失败',
    });
    const runaway = makeService({});
    await expect(runaway.service.relaunch()).resolves.toBeUndefined();
    await expect(runaway.service.markReady()).resolves.toBeUndefined();
  });
});
