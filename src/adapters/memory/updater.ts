import { TouchstoneError } from '@kernel';
import type { RollbackInfo, RollbackResult, UpdateInfo, UpdateProgress, UpdaterPort } from '@ports';

export interface MemoryUpdaterOptions {
  currentVersion?: string;
  /** 固定结果或延迟求值；用于测试有更新/无更新/失败分支。 */
  update?: UpdateInfo | (() => Promise<UpdateInfo>);
  downloadError?: unknown;
  rollbackInfo?: RollbackInfo;
  rollbackResult?: RollbackResult;
  rollbackError?: unknown;
  /** 测试断言：记录被调用的方法顺序。 */
  calls?: string[];
}

/** 浏览器预览/测试用内存更新器：不发网络请求，所有行为由选项驱动。 */
export function createMemoryUpdater(options: MemoryUpdaterOptions = {}): UpdaterPort & {
  calls: string[];
} {
  const calls = options.calls ?? [];
  const version = options.currentVersion ?? '0.0.0-memory';
  const rollbackInfo: RollbackInfo = options.rollbackInfo ?? { available: false };
  return {
    calls,
    async currentVersion() {
      calls.push('currentVersion');
      return version;
    },
    async check() {
      calls.push('check');
      if (typeof options.update === 'function') return options.update();
      return options.update ?? { available: false, currentVersion: version };
    },
    async downloadAndInstall(onProgress) {
      calls.push('downloadAndInstall');
      if (options.downloadError !== undefined) throw options.downloadError;
      const steps: UpdateProgress[] = [
        { downloaded: 25, total: 100, percent: 25 },
        { downloaded: 100, total: 100, percent: 100 },
      ];
      for (const step of steps) onProgress(step);
    },
    async relaunch() {
      calls.push('relaunch');
    },
    async markReady() {
      calls.push('markReady');
    },
    async rollbackInfo() {
      calls.push('rollbackInfo');
      return rollbackInfo;
    },
    async rollback() {
      calls.push('rollback');
      if (options.rollbackError !== undefined) throw options.rollbackError;
      if (!rollbackInfo.available) {
        throw new TouchstoneError(
          'FILE_NOT_FOUND',
          'No previous app version is available for rollback',
        );
      }
      return (
        options.rollbackResult ?? {
          rolledBack: true,
          version: rollbackInfo.version ?? '0.0.0-memory',
        }
      );
    },
  };
}

/** 无宿主环境（浏览器预览且未注入内存实现）的明确不可用实现。 */
export function createUnavailableUpdater(): UpdaterPort {
  const unavailable = (): never => {
    throw new TouchstoneError(
      'STATE_INVALID',
      'In-app updates are not supported in this environment',
    );
  };
  return {
    currentVersion: async () => '0.0.0-web',
    check: async () => ({
      available: false,
      currentVersion: '0.0.0-web',
    }),
    downloadAndInstall: async () => unavailable(),
    relaunch: async () => unavailable(),
    markReady: async () => undefined,
    rollbackInfo: async () => ({ available: false }),
    rollback: async () => unavailable(),
  };
}
