/**
 * 应用更新服务（T3 · D3/D4，ADR 0075）：编排「检查 → 下载安装（进度回调）→ 等待用户点重启 → relaunch」。
 * 不自动下载、不自动重启；启动检查默认关闭且关闭时不发任何网络请求；错误统一映射为可读的 TouchstoneError。
 */
import { TouchstoneError, isTouchstoneError, toTouchstoneError } from '@kernel';
import type { RollbackInfo, RollbackResult, UpdateInfo, UpdateProgress, UpdaterPort } from '@ports';

export interface StartupCheckPreference {
  get(): boolean;
}

export interface UpdaterServiceDeps {
  readonly port: UpdaterPort;
  /** 启动时检查偏好（默认关），由界面 prefs.ts 注入。 */
  readonly startupCheck: StartupCheckPreference;
}

export interface UpdaterService {
  currentVersion(): Promise<string>;
  check(): Promise<UpdateInfo>;
  /** 下载并安装：完成后不 relaunch，必须由用户显式调用 relaunch。 */
  download(onProgress?: (progress: UpdateProgress) => void): Promise<void>;
  relaunch(): Promise<void>;
  markReady(): Promise<void>;
  rollbackInfo(): Promise<RollbackInfo>;
  rollback(): Promise<RollbackResult>;
  startupCheckEnabled(): boolean;
  /** 仅当偏好开启时检查；关闭返回 null 且不访问网络；静默失败不打断启动。 */
  checkOnStartup(): Promise<UpdateInfo | null>;
}

export function mapUpdaterError(
  error: unknown,
  phase: 'check' | 'download' | 'relaunch' | 'rollback' | 'info',
): TouchstoneError {
  if (isTouchstoneError(error)) return error;
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const lower = raw.toLowerCase();
  if (
    /network|offline|timeout|econn|enotfound|dns|connect|request|网络|连接|更新服务/.test(lower)
  ) {
    return new TouchstoneError(
      'HTTP_TRANSPORT',
      'Update check failed: unable to reach the update service; check your network and retry',
      {
        cause: error,
        retryable: true,
      },
    );
  }
  if (/signature|minisign|signed|签名/.test(lower)) {
    return new TouchstoneError(
      'INVALID_INPUT',
      'Update signature verification failed; installation rejected',
      {
        cause: error,
      },
    );
  }
  if (/no space|disk full|enospc|磁盘空间/.test(lower)) {
    return new TouchstoneError(
      'DISK_FULL',
      'Not enough disk space to download or write the update',
      {
        cause: error,
        retryable: true,
      },
    );
  }
  if (/permission|eacces|erofs|readonly|read-only|write|写入|只读|权限/.test(lower)) {
    return new TouchstoneError(
      'FILE_READ_ONLY',
      'Unable to write the update file: directory is not writable',
      {
        cause: error,
      },
    );
  }
  const fallbackMessage =
    phase === 'download'
      ? 'Update download failed; try again later'
      : phase === 'relaunch'
        ? 'Failed to restart the app; restart manually to finish the update'
        : phase === 'rollback'
          ? 'Failed to roll back to the previous version'
          : 'Update check failed; try again later';
  const mapped = toTouchstoneError(error, phase === 'rollback' ? 'FILE_READ_ONLY' : 'INTERNAL');
  return mapped.message && mapped.message !== raw
    ? mapped
    : new TouchstoneError(mapped.code, `${fallbackMessage}${raw ? `：${raw}` : ''}`, {
        cause: error,
        ...(mapped.detail ? { detail: mapped.detail } : {}),
      });
}

export function createUpdaterService(deps: UpdaterServiceDeps): UpdaterService {
  const { port } = deps;
  let lastCheck: UpdateInfo | null = null;

  async function check(): Promise<UpdateInfo> {
    try {
      const info = await port.check();
      lastCheck = info;
      return info;
    } catch (error) {
      throw mapUpdaterError(error, 'check');
    }
  }

  return {
    async currentVersion() {
      try {
        return await port.currentVersion();
      } catch (error) {
        throw mapUpdaterError(error, 'info');
      }
    },
    check,
    async download(onProgress) {
      if (lastCheck && !lastCheck.available) {
        throw new TouchstoneError('STATE_INVALID', 'Already up to date; nothing to download');
      }
      try {
        await port.downloadAndInstall((progress) => onProgress?.(progress));
      } catch (error) {
        throw mapUpdaterError(error, 'download');
      }
    },
    async relaunch() {
      try {
        await port.relaunch();
      } catch (error) {
        throw mapUpdaterError(error, 'relaunch');
      }
    },
    async markReady() {
      try {
        await port.markReady();
      } catch (error) {
        throw mapUpdaterError(error, 'info');
      }
    },
    async rollbackInfo() {
      try {
        return await port.rollbackInfo();
      } catch (error) {
        throw mapUpdaterError(error, 'info');
      }
    },
    async rollback() {
      try {
        return await port.rollback();
      } catch (error) {
        throw mapUpdaterError(error, 'rollback');
      }
    },
    startupCheckEnabled() {
      return deps.startupCheck.get();
    },
    async checkOnStartup() {
      if (!deps.startupCheck.get()) return null;
      try {
        return await check();
      } catch {
        return null;
      }
    },
  };
}
