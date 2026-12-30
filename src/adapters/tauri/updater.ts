import { Channel, invoke as tauriInvoke } from '@tauri-apps/api/core';
import { TouchstoneError, toTouchstoneError } from '@kernel';
import type { RollbackInfo, RollbackResult, UpdateInfo, UpdateProgress, UpdaterPort } from '@ports';
import type { InvokeFn } from './fs';

/** Tauri Channel 的最小形状：默认走官方 Channel，测试注入普通对象即可。 */
export interface ProgressChannel {
  onmessage: ((message: unknown) => void) | null;
}

export type ProgressChannelFactory = () => ProgressChannel;

const defaultChannelFactory: ProgressChannelFactory = () =>
  new Channel<UpdateProgress>() as unknown as ProgressChannel;

function isStringOrUndefined(value: unknown): value is string | undefined {
  return value === undefined || typeof value === 'string';
}

function parseUpdateInfo(value: unknown): UpdateInfo {
  if (typeof value !== 'object' || value === null) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid update check result format');
  }
  const payload = value as Record<string, unknown>;
  if (
    typeof payload.available !== 'boolean' ||
    !isStringOrUndefined(payload.version) ||
    !isStringOrUndefined(payload.notes) ||
    !isStringOrUndefined(payload.publishedAt) ||
    !isStringOrUndefined(payload.currentVersion)
  ) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid update check result format');
  }
  if (payload.available && (typeof payload.version !== 'string' || payload.version.trim() === '')) {
    throw new TouchstoneError('STATE_INVALID', 'Update check result is missing a version');
  }
  return {
    available: payload.available,
    ...(typeof payload.version === 'string' ? { version: payload.version } : {}),
    ...(typeof payload.notes === 'string' ? { notes: payload.notes } : {}),
    ...(typeof payload.publishedAt === 'string' ? { publishedAt: payload.publishedAt } : {}),
    ...(typeof payload.currentVersion === 'string'
      ? { currentVersion: payload.currentVersion }
      : {}),
  };
}

function parseRollbackInfo(value: unknown): RollbackInfo {
  if (typeof value !== 'object' || value === null) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid rollback status format');
  }
  const payload = value as Record<string, unknown>;
  if (
    typeof payload.available !== 'boolean' ||
    !isStringOrUndefined(payload.version) ||
    !isStringOrUndefined(payload.rolledBackTo) ||
    !isStringOrUndefined(payload.failureReason)
  ) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid rollback status format');
  }
  return {
    available: payload.available,
    ...(typeof payload.version === 'string' ? { version: payload.version } : {}),
    ...(typeof payload.rolledBackTo === 'string' ? { rolledBackTo: payload.rolledBackTo } : {}),
    ...(typeof payload.failureReason === 'string' ? { failureReason: payload.failureReason } : {}),
  };
}

function parseRollbackResult(value: unknown): RollbackResult {
  if (typeof value !== 'object' || value === null) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid rollback result format');
  }
  const payload = value as Record<string, unknown>;
  if (
    typeof payload.rolledBack !== 'boolean' ||
    typeof payload.version !== 'string' ||
    payload.version.trim() === ''
  ) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid rollback result format');
  }
  return { rolledBack: payload.rolledBack, version: payload.version };
}

function parseProgress(value: unknown): UpdateProgress {
  if (typeof value !== 'object' || value === null) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid update progress format');
  }
  const payload = value as Record<string, unknown>;
  if (typeof payload.downloaded !== 'number' || !Number.isFinite(payload.downloaded)) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid update progress format');
  }
  if (payload.total !== undefined && typeof payload.total !== 'number') {
    throw new TouchstoneError('STATE_INVALID', 'Invalid update progress format');
  }
  if (payload.percent !== undefined && typeof payload.percent !== 'number') {
    throw new TouchstoneError('STATE_INVALID', 'Invalid update progress format');
  }
  return {
    downloaded: payload.downloaded,
    ...(typeof payload.total === 'number' ? { total: payload.total } : {}),
    ...(typeof payload.percent === 'number' ? { percent: payload.percent } : {}),
  };
}

/** 桌面端：封装 Rust `updater_*` 命令与 `app_info` 版本读取（不直接使用插件 JS API）。 */
export function createTauriUpdater(
  invoke: InvokeFn = tauriInvoke as unknown as InvokeFn,
  channelFactory: ProgressChannelFactory = defaultChannelFactory,
): UpdaterPort {
  return {
    async currentVersion() {
      try {
        const info = await invoke('app_info');
        if (typeof info !== 'object' || info === null) {
          throw new TouchstoneError('STATE_INVALID', 'Invalid app info format');
        }
        const version = (info as Record<string, unknown>).version;
        if (typeof version !== 'string' || version.trim() === '') {
          throw new TouchstoneError('STATE_INVALID', 'Invalid app version format');
        }
        return version;
      } catch (error) {
        throw toTouchstoneError(error, 'STATE_INVALID');
      }
    },
    async check() {
      try {
        return parseUpdateInfo(await invoke('updater_check'));
      } catch (error) {
        throw toTouchstoneError(error, 'HTTP_TRANSPORT');
      }
    },
    async downloadAndInstall(onProgress) {
      try {
        const channel = channelFactory();
        channel.onmessage = (message) => {
          onProgress(parseProgress(message));
        };
        await invoke('updater_download_install', { onProgress: channel });
      } catch (error) {
        throw toTouchstoneError(error, 'INTERNAL');
      }
    },
    async relaunch() {
      try {
        await invoke('updater_relaunch');
      } catch (error) {
        throw toTouchstoneError(error, 'INTERNAL');
      }
    },
    async markReady() {
      try {
        await invoke('updater_mark_ready');
      } catch (error) {
        throw toTouchstoneError(error, 'STATE_INVALID');
      }
    },
    async rollbackInfo() {
      try {
        return parseRollbackInfo(await invoke('updater_rollback_info'));
      } catch (error) {
        throw toTouchstoneError(error, 'STATE_INVALID');
      }
    },
    async rollback() {
      try {
        return parseRollbackResult(await invoke('updater_rollback'));
      } catch (error) {
        throw toTouchstoneError(error, 'FILE_READ_ONLY');
      }
    },
  };
}
