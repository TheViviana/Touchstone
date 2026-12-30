import { describe, expect, it } from 'vitest';
import { TouchstoneError } from '@kernel';
import type { UpdateProgress } from '@ports';
import { createTauriUpdater, type ProgressChannel } from './updater';
import type { InvokeFn } from './fs';

function makeInvoke(handlers: Record<string, () => unknown>) {
  const calls: Array<{ command: string; args?: Record<string, unknown> }> = [];
  const invoke: InvokeFn = async (command, args) => {
    calls.push({ command, ...(args ? { args } : {}) });
    const handler = handlers[command];
    if (!handler) throw new Error(`unexpected ${command}`);
    return handler();
  };
  return { invoke, calls };
}

describe('Tauri 更新适配器', () => {
  it('读取应用版本并逐字段校验', async () => {
    const { invoke } = makeInvoke({ app_info: () => ({ version: '0.5.0', workspace: '/w' }) });
    const updater = createTauriUpdater(invoke);
    expect(await updater.currentVersion()).toBe('0.5.0');

    const invalid = createTauriUpdater(async () => ({ version: '' }));
    await expect(invalid.currentVersion()).rejects.toMatchObject({
      code: 'STATE_INVALID',
      message: 'Invalid app version format',
    });
    const nullInfo = createTauriUpdater(async () => null);
    await expect(nullInfo.currentVersion()).rejects.toMatchObject({ code: 'STATE_INVALID' });
    const thrown = createTauriUpdater(async () => {
      throw new TouchstoneError('INTERNAL', 'boom');
    });
    await expect(thrown.currentVersion()).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  it('检查更新：有更新与无更新都通过校验', async () => {
    const available = createTauriUpdater(
      makeInvoke({
        updater_check: () => ({
          available: true,
          version: '0.6.0',
          notes: '更新说明',
          publishedAt: '2026-12-27T00:00:00Z',
          currentVersion: '0.5.0',
        }),
      }).invoke,
    );
    expect(await available.check()).toEqual({
      available: true,
      version: '0.6.0',
      notes: '更新说明',
      publishedAt: '2026-12-27T00:00:00Z',
      currentVersion: '0.5.0',
    });

    const latest = createTauriUpdater(
      makeInvoke({ updater_check: () => ({ available: false, currentVersion: '0.5.0' }) }).invoke,
    );
    expect(await latest.check()).toMatchObject({ available: false });

    for (const bad of [
      null,
      { available: 'yes' },
      { available: true },
      { available: true, version: '' },
      { available: false, notes: 42 },
      { available: false, publishedAt: null },
      { available: false, currentVersion: 1 },
    ]) {
      const updater = createTauriUpdater(async () => bad);
      await expect(updater.check()).rejects.toMatchObject({ code: 'STATE_INVALID' });
    }
  });

  it('检查更新：原生错误保留业务码，未知错误回落 HTTP_TRANSPORT', async () => {
    const coded = createTauriUpdater(async () => {
      throw { code: 'HTTP_TRANSPORT', message: '离线', retryable: true };
    });
    await expect(coded.check()).rejects.toMatchObject({ code: 'HTTP_TRANSPORT', message: '离线' });
    const unknown = createTauriUpdater(async () => {
      throw new Error('boom');
    });
    await expect(unknown.check()).rejects.toMatchObject({ code: 'HTTP_TRANSPORT' });
  });

  it('下载安装：进度 channel 逐条校验并回调；错误映射为 INTERNAL', async () => {
    let captured: ProgressChannel | null = null;
    const factory = () => {
      const channel: ProgressChannel = { onmessage: null };
      captured = channel;
      return channel;
    };
    let receivedArgs: Record<string, unknown> | undefined;
    const invoke: InvokeFn = async (command, args) => {
      expect(command).toBe('updater_download_install');
      receivedArgs = args;
      const channel = args?.onProgress as ProgressChannel;
      channel.onmessage?.({ downloaded: 50, total: 100, percent: 50 });
      channel.onmessage?.({ downloaded: 100, total: 100 });
      return undefined;
    };
    const updater = createTauriUpdater(invoke, factory);
    const progress: UpdateProgress[] = [];
    await updater.downloadAndInstall((step) => progress.push(step));
    expect(captured).not.toBeNull();
    expect(receivedArgs?.onProgress).toBe(captured);
    expect(progress).toEqual([
      { downloaded: 50, total: 100, percent: 50 },
      { downloaded: 100, total: 100 },
    ]);

    for (const bad of [
      null,
      { downloaded: 'x' },
      { downloaded: 1, total: 'x' },
      { downloaded: 1, percent: 'x' },
    ]) {
      const invalid = createTauriUpdater(async (_command, args) => {
        (args?.onProgress as ProgressChannel).onmessage?.(bad);
        return undefined;
      }, factory);
      const seen: UpdateProgress[] = [];
      await expect(invalid.downloadAndInstall((step) => seen.push(step))).rejects.toMatchObject({
        code: 'STATE_INVALID',
      });
    }

    const failing = createTauriUpdater(async () => {
      throw new Error('disk write failed');
    }, factory);
    await expect(failing.downloadAndInstall(() => undefined)).rejects.toMatchObject({
      code: 'INTERNAL',
      message: 'disk write failed',
    });
  });

  it('重启、就绪标记、回滚信息与回滚结果', async () => {
    const { invoke, calls } = makeInvoke({
      updater_relaunch: () => null,
      updater_mark_ready: () => null,
      updater_rollback_info: () => ({
        available: true,
        version: '0.4.0',
        rolledBackTo: '0.4.0',
        failureReason: '原因',
      }),
      updater_rollback: () => ({ rolledBack: true, version: '0.5.0' }),
    });
    const updater = createTauriUpdater(invoke);
    await updater.relaunch();
    await updater.markReady();
    expect(await updater.rollbackInfo()).toEqual({
      available: true,
      version: '0.4.0',
      rolledBackTo: '0.4.0',
      failureReason: '原因',
    });
    expect(await updater.rollback()).toEqual({ rolledBack: true, version: '0.5.0' });
    expect(calls.map((call) => call.command)).toEqual([
      'updater_relaunch',
      'updater_mark_ready',
      'updater_rollback_info',
      'updater_rollback',
    ]);
  });

  it('回滚信息/结果结构非法与调用失败都有稳定错误码', async () => {
    for (const bad of [
      null,
      { available: 'no' },
      { available: false, version: 1 },
      { available: false, rolledBackTo: 1 },
      { available: false, failureReason: 1 },
    ]) {
      const updater = createTauriUpdater(async () => bad);
      await expect(updater.rollbackInfo()).rejects.toMatchObject({ code: 'STATE_INVALID' });
    }
    for (const bad of [
      null,
      { rolledBack: true },
      { rolledBack: 'yes', version: '0.4.0' },
      { rolledBack: true, version: '' },
    ]) {
      const updater = createTauriUpdater(async () => bad);
      await expect(updater.rollback()).rejects.toMatchObject({ code: 'STATE_INVALID' });
    }
    const failingInfo = createTauriUpdater(async () => {
      throw new Error('info fail');
    });
    await expect(failingInfo.rollbackInfo()).rejects.toMatchObject({ code: 'STATE_INVALID' });
    const failingRollback = createTauriUpdater(async () => {
      throw { code: 'FILE_NOT_FOUND', message: '没有备份' };
    });
    await expect(failingRollback.rollback()).rejects.toMatchObject({ code: 'FILE_NOT_FOUND' });
    const failingRelaunch = createTauriUpdater(async () => {
      throw new Error('relaunch fail');
    });
    await expect(failingRelaunch.relaunch()).rejects.toMatchObject({ code: 'INTERNAL' });
    await expect(failingRelaunch.markReady()).rejects.toMatchObject({ code: 'STATE_INVALID' });
  });
});
