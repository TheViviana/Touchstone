import { fnv1a64 } from '@kernel';
import type { RagChunk, RagIndexStatus, RagManifest, VectorHit } from '@kernel';
import { validateManifest } from '@kernel';
import type { LoadedIndexData, VectorIndexPort } from '@ports';
import type { InvokeFn } from './fs';
import type { FsPort } from './fs';
import { toTouchstoneError } from '@kernel';

export const RAG_STAGING_DIR = '.touchstone/index.staging';

export interface TauriVectorIndexOptions {
  invoke: InvokeFn;
  fs: FsPort;
}

function encodeVectors(vectors: Float32Array): Uint8Array {
  const bytes = new Uint8Array(vectors.length * 4);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < vectors.length; index += 1) {
    view.setFloat32(index * 4, vectors[index]!, true);
  }
  return bytes;
}

function decodeVectors(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = Math.floor(bytes.byteLength / 4);
  const vectors = new Float32Array(count);
  for (let index = 0; index < count; index += 1) {
    vectors[index] = view.getFloat32(index * 4, true);
  }
  return vectors;
}

/**
 * Tauri 侧向量索引适配器：暂存文件经 FsPort 写入 `.touchstone/index.staging/`，
 * 再由 Rust `rag_index_commit` 原子换目录、校验与加载；检索/状态/重载全部走 Rust。
 */
export function createTauriVectorIndex(options: TauriVectorIndexOptions): VectorIndexPort {
  const { invoke, fs } = options;

  async function call<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
    try {
      return (await invoke(command, args)) as T;
    } catch (error) {
      throw toTouchstoneError(error);
    }
  }

  return {
    async status() {
      return call<RagIndexStatus>('rag_index_status');
    },

    async reload() {
      return call<RagIndexStatus>('rag_index_reload');
    },

    async search({ vector, topK }) {
      return call<VectorHit[]>('rag_index_search', { query: Array.from(vector), topK });
    },

    async commit({ manifest, chunks, vectors }) {
      const payload: RagManifest = { ...manifest, fingerprint: '' };
      try {
        await call<boolean>('fs_ensure_dir', { path: RAG_STAGING_DIR });
      } catch (error) {
        throw toTouchstoneError(error);
      }
      await fs.writeAtomic(
        `${RAG_STAGING_DIR}/manifest.json`,
        `${JSON.stringify(payload, null, 2)}\n`,
      );
      const lines = chunks.map((chunk) => JSON.stringify(chunk)).join('\n');
      await fs.writeAtomic(`${RAG_STAGING_DIR}/chunks.jsonl`, `${lines}\n`);
      await fs.writeBytes(`${RAG_STAGING_DIR}/vectors.bin`, encodeVectors(vectors));
      return call<RagIndexStatus>('rag_index_commit');
    },

    async load() {
      const manifestPath = '.touchstone/index/manifest.json';
      try {
        const info = await fs.stat(manifestPath);
        if (!info.exists || !info.isFile) return null;
        const manifestRaw = await fs.readText(manifestPath);
        const manifest = JSON.parse(manifestRaw) as RagManifest;
        if (!validateManifest(manifest).ok) return null;
        const chunksRaw = await fs.readText('.touchstone/index/chunks.jsonl');
        const chunks: RagChunk[] = chunksRaw
          .split('\n')
          .filter((line) => line.trim() !== '')
          .map((line) => JSON.parse(line) as RagChunk);
        const vectors = decodeVectors(await fs.readBytes('.touchstone/index/vectors.bin'));
        if (vectors.length !== manifest.chunkCount * manifest.dim) return null;
        const data: LoadedIndexData = { manifest, chunks, vectors };
        return data;
      } catch {
        return null;
      }
    },
  };
}

/** 仅测试/内存场景使用：不落盘，指纹算法与 Rust 不同，但结构一致。 */
export function memoryFingerprint(chunks: readonly RagChunk[], vectorCount: number): string {
  return fnv1a64(`${chunks.map((chunk) => chunk.id).join('|')}:${vectorCount}`);
}
