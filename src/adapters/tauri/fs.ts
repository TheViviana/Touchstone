import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { TouchstoneError, toTouchstoneError } from '@kernel';

export interface FsEntry {
  name: string;
  path: string;
  kind: 'file' | 'dir';
  size: number;
}

export interface FsStat {
  exists: boolean;
  isFile: boolean;
  isDir: boolean;
  size: number;
  path: string;
}

export interface FsWriteResult {
  hash: string;
  bytes: number;
}

export interface FsPort {
  readText(path: string): Promise<string>;
  readBytes(path: string): Promise<Uint8Array>;
  writeAtomic(path: string, contents: string): Promise<FsWriteResult>;
  writeBytes(path: string, bytes: Uint8Array): Promise<FsWriteResult>;
  list(path: string): Promise<FsEntry[]>;
  /** 文件不存在时返回 exists=false，不抛错（新建笔记依赖此语义）。 */
  stat(path: string): Promise<FsStat>;
  /** 原子移动/替换普通文件；目标旧内容由 Rust 备份进 trash。 */
  moveFile(from: string, to: string): Promise<boolean>;
  moveToTrash(path: string): Promise<string>;
  hashFile(path: string): Promise<string>;
}

export type InvokeFn = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

function assertRelative(path: string): void {
  if (
    !path.trim() ||
    path.startsWith('/') ||
    path.includes('\\') ||
    path.includes('\0') ||
    path.split('/').includes('..')
  ) {
    throw new TouchstoneError('FILE_ESCAPE', `Path must be inside the workspace: ${path}`);
  }
}

export function createTauriFs(invoke: InvokeFn = tauriInvoke as unknown as InvokeFn): FsPort {
  async function call<T>(command: string, args: Record<string, unknown>): Promise<T> {
    try {
      return (await invoke(command, args)) as T;
    } catch (error) {
      throw toTouchstoneError(error);
    }
  }

  return {
    async readText(path) {
      assertRelative(path);
      return call<string>('fs_read_text', { path });
    },

    async readBytes(path) {
      assertRelative(path);
      const result = await call<Uint8Array | ArrayBuffer | number[]>('fs_read_bytes', { path });
      if (result instanceof Uint8Array) return result;
      if (result instanceof ArrayBuffer) return new Uint8Array(result);
      return Uint8Array.from(result);
    },

    async writeAtomic(path, contents) {
      assertRelative(path);
      return call<FsWriteResult>('fs_write_atomic', { path, contents });
    },

    async writeBytes(path, bytes) {
      assertRelative(path);
      return call<FsWriteResult>('fs_write_bytes', { path, bytes: Array.from(bytes) });
    },

    async list(path) {
      assertRelative(path);
      return call<FsEntry[]>('fs_list', { path });
    },

    async stat(path) {
      assertRelative(path);
      return call<FsStat>('fs_stat', { path });
    },

    async moveFile(from, to) {
      assertRelative(from);
      assertRelative(to);
      return call<boolean>('fs_move_file', { from, to });
    },

    async moveToTrash(path) {
      assertRelative(path);
      return call<string>('fs_move_to_trash', { path });
    },

    async hashFile(path) {
      assertRelative(path);
      return call<string>('hash_file', { path });
    },
  };
}
