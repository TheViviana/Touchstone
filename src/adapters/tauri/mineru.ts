import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { toTouchstoneError } from '@kernel';
import type { MineruIo } from '../importers/mineru/client';
import type { MineruProbeResult, MineruRunner } from '../importers/mineru/probe';
import { mineruVersionHint, parseMineruVersion } from '@kernel';
import type { FsPort, InvokeFn } from './fs';

export const MINERU_TMP_ROOT = '.touchstone/tmp/mineru';
const MINERU_DEFAULT_TIMEOUT_MS = 1_800_000;
/** 引擎产物目录最多两层；这里仍设上限，避免异常输出把界面拖死。 */
const MAX_LISTED_FILES = 1_000;

async function call<T>(
  invoke: InvokeFn,
  command: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  try {
    return (await invoke(command, args)) as T;
  } catch (error) {
    throw toTouchstoneError(error);
  }
}

/** 子进程执行走 Rust：argv、路径、超时、并发与遥测开关都在原生侧固定。 */
export function createTauriMineruRunner(
  invoke: InvokeFn = tauriInvoke as unknown as InvokeFn,
): MineruRunner {
  return async (input) => {
    const response = await call<{ code: number }>(invoke, 'mineru_run', {
      request: {
        bin: input.bin,
        args: [...input.args],
        cwd: input.cwd ?? '',
        timeoutMs: input.timeoutMs ?? MINERU_DEFAULT_TIMEOUT_MS,
      },
    });
    // stdout/stderr 不回传：里面可能有正文，日志口径由原生侧收口。
    return { code: response.code, stdout: '', stderr: '' };
  };
}

/**
 * 探测由 Rust 找二进制并跑 `--version`，版本窗口与提示仍由这里决定：
 * 原生侧只回答"系统里有什么"，策略留在适配层，便于和单测保持同一口径。
 */
export function createTauriMineruProbe(
  invoke: InvokeFn = tauriInvoke as unknown as InvokeFn,
  configuredBin: () => string | undefined = () => undefined,
): () => Promise<MineruProbeResult> {
  return async () => {
    const bin = configuredBin()?.trim() ?? '';
    const response = await call<{
      found: boolean;
      bin?: string;
      version?: string | null;
      versionOutput?: string;
      reason?: string;
    }>(invoke, 'mineru_probe', { request: { configuredBin: bin === '' ? null : bin } });

    if (!response.found || !response.bin) {
      return { available: false, reason: response.reason ?? 'mineru-kit not found' };
    }
    // 原生侧已解析版本时直接采信；兼容旧宿主只回 versionOutput 的情况再本地解析。
    const version =
      (response.version ? parseMineruVersion(response.version) : null) ??
      parseMineruVersion(response.versionOutput ?? '');
    if (!version) {
      return {
        available: false,
        bin: response.bin,
        reason: 'Could not detect the version from MinerU output',
      };
    }
    const hint = mineruVersionHint(version);
    if (hint !== '') {
      return { available: false, bin: response.bin, version, reason: hint };
    }
    return { available: true, bin: response.bin, version };
  };
}

/** 临时目录与产物读取：建目录、清理、列文件走原生命令，读文本/字节复用 fs 适配器。 */
export function createTauriMineruIo(options: { fs: FsPort; invoke?: InvokeFn }): MineruIo {
  const invoke = options.invoke ?? (tauriInvoke as unknown as InvokeFn);

  async function collect(dir: string, files: string[]): Promise<void> {
    for (const entry of await options.fs.list(dir)) {
      if (files.length >= MAX_LISTED_FILES) return;
      if (entry.kind === 'dir') {
        await collect(entry.path, files);
        continue;
      }
      files.push(entry.path);
    }
  }

  return {
    ensureDir: async (path) => {
      await call(invoke, 'fs_ensure_dir', { path });
    },
    removeDir: async (path) => {
      await call(invoke, 'mineru_cleanup', { dir: path });
    },
    extractArchive: async (archive, dest) => {
      await call(invoke, 'mineru_extract', { archive, dest });
    },
    listFiles: async (dir) => {
      const files: string[] = [];
      await collect(dir, files);
      return files;
    },
    readText: (path) => options.fs.readText(path),
    readBytes: (path) => options.fs.readBytes(path),
    statSize: async (path) => (await options.fs.stat(path)).size,
  };
}
