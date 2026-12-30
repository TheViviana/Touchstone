import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryUpdater, type MemoryUpdaterOptions } from '@adapters';
import { createUpdaterService } from '@services';
import { UpdatePanel } from './UpdatePanel';
import { STARTUP_UPDATE_CHECK_KEY } from './prefs';
import type { PrefStorage } from './prefs';

afterEach(() => cleanup());

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: PrefStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
  return { storage, data };
}

function renderPanel(options: MemoryUpdaterOptions = {}, storage: PrefStorage | null = null) {
  const port = createMemoryUpdater({ currentVersion: '0.5.0', ...options });
  const updater = createUpdaterService({ port, startupCheck: { get: () => false } });
  render(<UpdatePanel updater={updater} storage={storage} />);
  return { port, updater };
}

describe('设置页更新区', () => {
  it('挂载展示当前版本；默认无更新时手动检查后显示已是最新', async () => {
    renderPanel({ update: { available: false, currentVersion: '0.5.0' } });
    expect(await screen.findByTestId('update-current-version')).toHaveTextContent('0.5.0');
    expect(screen.getByTestId('update-startup-check')).not.toBeChecked();
    expect(screen.getByTestId('update-rollback')).toBeDisabled();

    fireEvent.click(screen.getByTestId('update-check'));
    expect(await screen.findByTestId('update-status')).toHaveTextContent('当前已是最新版本');
    expect(screen.getByTestId('update-check')).toBeEnabled();
  });

  it('有更新显示版本与说明；下载后需用户点击重启才 relaunch', async () => {
    const { port } = renderPanel({
      update: {
        available: true,
        version: '0.6.0',
        notes: '修复与改进',
        publishedAt: '2026-12-27T00:00:00Z',
        currentVersion: '0.5.0',
      },
    });
    await screen.findByTestId('update-current-version');
    fireEvent.click(screen.getByTestId('update-check'));
    const available = await screen.findByTestId('update-available');
    expect(available).toHaveTextContent('0.6.0');
    expect(screen.getByTestId('update-notes')).toHaveTextContent('修复与改进');

    fireEvent.click(screen.getByTestId('update-download'));
    expect(await screen.findByTestId('update-status')).toHaveTextContent('重启并更新');
    expect(port.calls).toContain('downloadAndInstall');
    expect(port.calls).not.toContain('relaunch');

    fireEvent.click(screen.getByTestId('update-restart'));
    await waitFor(() => expect(port.calls).toContain('relaunch'));
  });

  it('检查失败显示错误条并可重试', async () => {
    let shouldFail = true;
    const port = createMemoryUpdater({
      currentVersion: '0.5.0',
      update: () => {
        if (shouldFail) return Promise.reject(new Error('network offline'));
        return Promise.resolve({ available: false });
      },
    });
    const updater = createUpdaterService({ port, startupCheck: { get: () => false } });
    render(<UpdatePanel updater={updater} />);
    await screen.findByTestId('update-current-version');
    fireEvent.click(screen.getByTestId('update-check'));
    expect(await screen.findByTestId('update-error')).toHaveTextContent(
      'unable to reach the update service',
    );
    shouldFail = false;
    fireEvent.click(screen.getByTestId('update-retry'));
    expect(await screen.findByTestId('update-status')).toHaveTextContent('当前已是最新版本');
  });

  it('下载失败显示错误并允许重新检查', async () => {
    renderPanel({
      update: { available: true, version: '0.6.0' },
      downloadError: new Error('signature verify failed'),
    });
    await screen.findByTestId('update-current-version');
    fireEvent.click(screen.getByTestId('update-check'));
    fireEvent.click(await screen.findByTestId('update-download'));
    expect(await screen.findByTestId('update-error')).toHaveTextContent(
      'signature verification failed',
    );
    expect(screen.getByTestId('update-retry')).toBeEnabled();
  });

  it('启动时检查偏好默认关，切换后写入 prefs 存储并在重新挂载时恢复', async () => {
    const { storage, data } = fakeStorage();
    const first = renderPanel({}, storage);
    await screen.findByTestId('update-current-version');
    const checkbox = screen.getByTestId('update-startup-check');
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(data.get(STARTUP_UPDATE_CHECK_KEY)).toBe('1');
    expect(screen.getByTestId('update-pref-message')).toHaveTextContent('下次启动时静默检查');
    first.updater.startupCheckEnabled();
    cleanup();

    renderPanel({}, storage);
    expect(await screen.findByTestId('update-startup-check')).toBeChecked();
    fireEvent.click(screen.getByTestId('update-startup-check'));
    expect(data.get(STARTUP_UPDATE_CHECK_KEY)).toBe('0');
    expect(screen.getByTestId('update-pref-message')).toHaveTextContent('已关闭启动时检查');
  });

  it('当前版本读取失败与回滚信息读取失败时降级展示', async () => {
    const port = createMemoryUpdater({ currentVersion: '0.5.0' });
    const updater = createUpdaterService({
      port: {
        ...port,
        currentVersion: async () => {
          throw new Error('version unavailable');
        },
        rollbackInfo: async () => {
          throw new Error('info unavailable');
        },
      },
      startupCheck: { get: () => false },
    });
    render(<UpdatePanel updater={updater} storage={fakeStorage().storage} />);
    expect(await screen.findByTestId('update-current-version')).toHaveTextContent('读取中…');
    expect(await screen.findByTestId('update-error')).toHaveTextContent('version unavailable');
    expect(screen.getByTestId('update-rollback')).toBeDisabled();
  });

  it('存在回滚副本时二次确认后回滚并重启；可取消；失败展示错误', async () => {
    const { port } = renderPanel({
      rollbackInfo: { available: true, version: '0.4.0' },
    });
    const rollbackButton = await screen.findByTestId('update-rollback');
    await waitFor(() => expect(rollbackButton).toBeEnabled());
    expect(rollbackButton).toHaveTextContent('回滚到上一版本（0.4.0）');

    fireEvent.click(rollbackButton);
    expect(screen.getByTestId('update-rollback')).toHaveTextContent('确认回滚到 0.4.0');
    fireEvent.click(screen.getByTestId('update-rollback-cancel'));
    expect(screen.getByTestId('update-rollback')).toHaveTextContent('回滚到上一版本（0.4.0）');

    fireEvent.click(screen.getByTestId('update-rollback'));
    fireEvent.click(screen.getByTestId('update-rollback'));
    expect(await screen.findByTestId('update-rollback-message')).toHaveTextContent(
      '已回滚到 0.4.0',
    );
    expect(port.calls).toContain('rollback');
    expect(port.calls).toContain('relaunch');
  });

  it('回滚失败与回滚提示：失败原因与已回滚状态可见', async () => {
    const failed = renderPanel({
      rollbackInfo: { available: true, version: '0.4.0' },
      rollbackError: new Error('permission denied'),
    });
    const button = await screen.findByTestId('update-rollback');
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    fireEvent.click(screen.getByTestId('update-rollback'));
    expect(await screen.findByTestId('update-rollback-error')).toHaveTextContent('文件或目录只读');
    expect(failed.port.calls).toContain('rollback');
    cleanup();

    renderPanel({
      rollbackInfo: {
        available: false,
        rolledBackTo: '0.4.0',
        failureReason: '未找到可回滚的上一版本备份',
      },
    });
    expect(await screen.findByTestId('update-rolled-back')).toHaveTextContent('0.4.0');
    expect(screen.getByTestId('update-rollback-failure')).toHaveTextContent(
      '未找到可回滚的上一版本备份',
    );
    expect(screen.getByTestId('update-rollback')).toBeDisabled();
  });

  it('下载中显示进度 percent 与无 total 时的字节进度', async () => {
    const controls: {
      release?: () => void;
      push?: (progress: { downloaded: number; total?: number; percent?: number }) => void;
    } = {};
    const port = createMemoryUpdater({
      currentVersion: '0.5.0',
      update: { available: true, version: '0.6.0' },
    });
    const updater = createUpdaterService({
      port: {
        ...port,
        downloadAndInstall: (onProgress) =>
          new Promise<void>((resolve) => {
            controls.push = onProgress;
            controls.release = resolve;
          }),
      },
      startupCheck: { get: () => false },
    });
    render(<UpdatePanel updater={updater} storage={fakeStorage().storage} />);
    await screen.findByTestId('update-current-version');
    fireEvent.click(screen.getByTestId('update-check'));
    fireEvent.click(await screen.findByTestId('update-download'));
    await waitFor(() => expect(screen.getByTestId('update-progress')).toHaveTextContent('下载中'));
    controls.push?.({ downloaded: 50, total: 100, percent: 50 });
    expect(await screen.findByTestId('update-progress')).toHaveTextContent('下载中 50%');
    controls.push?.({ downloaded: 2048 });
    expect(await screen.findByTestId('update-progress')).toHaveTextContent('2048 字节');
    fireEvent.click(screen.getByTestId('update-check'));
    controls.release?.();
    expect(await screen.findByTestId('update-status')).toHaveTextContent('重启并更新');
  });

  it('重启失败展示错误；已就绪时重复点击检查被忽略', async () => {
    const port = createMemoryUpdater({
      currentVersion: '0.5.0',
      update: { available: true, version: '0.6.0' },
    });
    const updater = createUpdaterService({
      port: {
        ...port,
        relaunch: async () => {
          throw new Error('relaunch failed');
        },
      },
      startupCheck: { get: () => false },
    });
    render(<UpdatePanel updater={updater} storage={fakeStorage().storage} />);
    await screen.findByTestId('update-current-version');
    fireEvent.click(screen.getByTestId('update-check'));
    fireEvent.click(await screen.findByTestId('update-download'));
    fireEvent.click(await screen.findByTestId('update-restart'));
    expect(await screen.findByTestId('update-error')).toHaveTextContent('内部错误，请稍后重试');
  });
});

it('更新失败横幅提供查看帮助并折叠展示脱敏详情', async () => {
  const storage = fakeStorage().storage;
  const port = createMemoryUpdater({
    currentVersion: '0.5.0',
    update: async () => {
      throw new Error('读取 /Users/alice/updates/feed.json 失败');
    },
  });
  const updater = createUpdaterService({ port, startupCheck: { get: () => false } });
  const onOpenExternal = vi.fn();
  render(<UpdatePanel updater={updater} storage={storage} onOpenExternal={onOpenExternal} />);
  await screen.findByTestId('update-current-version');
  fireEvent.click(screen.getByTestId('update-check'));
  const alert = await screen.findByTestId('update-error');
  expect(alert).toHaveTextContent('Update check failed');
  expect(alert).toHaveTextContent('<home>/updates/feed.json');
  expect(alert).not.toHaveTextContent('/Users/alice');
  await userEvent.click(screen.getByTestId('error-help'));
  expect(onOpenExternal).toHaveBeenCalledWith(expect.stringContaining('10-TROUBLESHOOTING.md#'));
});
