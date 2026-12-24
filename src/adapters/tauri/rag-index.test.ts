import { expect, test } from 'vitest';
import { chunkDocument } from '@kernel';
import type { RagManifestDoc } from '@kernel';
import type { FsPort } from './fs';
import { RAG_STAGING_DIR, createTauriVectorIndex, memoryFingerprint } from './rag-index';

function fakeFs() {
  const files = new Map<string, string | Uint8Array>();
  const writes: string[] = [];
  const fs: FsPort = {
    async readText(path: string) {
      const value = files.get(path);
      return typeof value === 'string' ? value : '';
    },
    async readBytes(path: string) {
      const value = files.get(path);
      return value instanceof Uint8Array ? value : new Uint8Array();
    },
    async writeAtomic(path: string, content: string) {
      files.set(path, content);
      writes.push(path);
      return { path, bytes: content.length };
    },
    async writeBytes(path: string, content: string) {
      files.set(path, content);
      writes.push(path);
      return { path, bytes: content.length };
    },
    async ensureDir() {},
    async exists(path: string) {
      return files.has(path);
    },
    async stat(path: string) {
      return { exists: files.has(path), isFile: files.has(path), isDir: false, size: 0 };
    },
    async list() {
      return [];
    },
    async remove() {},
    async rename(from: string, to: string) {
      const value = files.get(from);
      if (value !== undefined) {
        files.set(to, value);
        files.delete(from);
      }
    },
  } as unknown as FsPort;
  return { fs, files, writes };
}

const chunks = chunkDocument({
  docId: 'doc-1',
  noteId: 'n1',
  title: '备份.md',
  text: '# 备份\n\n每周备份一次。',
  minChars: 1,
  overlap: 0,
});

const docs: RagManifestDoc[] = [
  { docId: 'doc-1', noteId: 'n1', title: '备份.md', contentHash: 'h', chunks: 1, tombstone: false },
];

const manifest = {
  version: 1 as const,
  indexVersion: '1',
  model: 'm',
  dim: 2,
  chunkCount: 1,
  docCount: 1,
  builtAt: '2026-12-24T00:00:00.000Z',
  fingerprint: '',
  docs,
};

test('Tauri 向量索引：提交写入暂存三文件再调用 rag_index_commit', async () => {
  const calls: Array<{ command: string; args?: Record<string, unknown> }> = [];
  const { fs, files, writes } = fakeFs();
  const invoke = async (command: string, args?: Record<string, unknown>) => {
    calls.push({ command, ...(args ? { args } : {}) });
    if (command === 'fs_ensure_dir') return true;
    if (command === 'rag_index_commit') {
      return {
        chunks: 1,
        dim: 2,
        indexVersion: '1',
        model: 'm',
        builtAt: 't',
        docCount: 1,
        drift: false,
        loadedFp: 'fp',
        chunksFileFp: 'fp',
        strategy: 'builtin-bm25-vector-rrf',
        lastError: null,
        loadMs: 1,
      };
    }
    return null;
  };
  const index = createTauriVectorIndex({ invoke: invoke as never, fs });
  const status = await index.commit({ manifest, chunks, vectors: Float32Array.from([1, 0]) });
  expect(calls[0]).toEqual({ command: 'fs_ensure_dir', args: { path: RAG_STAGING_DIR } });
  expect(calls[1]!.command).toBe('rag_index_commit');
  expect(writes).toEqual([
    `${RAG_STAGING_DIR}/manifest.json`,
    `${RAG_STAGING_DIR}/chunks.jsonl`,
    `${RAG_STAGING_DIR}/vectors.bin`,
  ]);
  const manifestSaved = JSON.parse(files.get(`${RAG_STAGING_DIR}/manifest.json`) as string) as {
    fingerprint: string;
  };
  expect(manifestSaved.fingerprint).toBe('');
  const vectors = files.get(`${RAG_STAGING_DIR}/vectors.bin`) as Uint8Array;
  expect(Array.from(vectors)).toEqual(Array.from(new Uint8Array(Float32Array.from([1, 0]).buffer)));
  expect(status.chunks).toBe(1);
});

test('Tauri 向量索引：状态/重载/检索转发参数并透传错误', async () => {
  const calls: Array<{ command: string; args?: Record<string, unknown> }> = [];
  const { fs } = fakeFs();
  const invoke = async (command: string, args?: Record<string, unknown>) => {
    calls.push({ command, ...(args ? { args } : {}) });
    if (command === 'rag_index_search') return [{ chunkId: 'c1', score: 0.9 }];
    if (command === 'rag_index_status' || command === 'rag_index_reload') {
      return { chunks: 0, drift: false };
    }
    throw { code: 'STATE_INVALID', message: '坏了' };
  };
  const index = createTauriVectorIndex({ invoke: invoke as never, fs });
  await expect(index.status()).resolves.toEqual({ chunks: 0, drift: false });
  await expect(index.reload()).resolves.toEqual({ chunks: 0, drift: false });
  await expect(index.search({ vector: [1, 0], topK: 3 })).resolves.toEqual([
    { chunkId: 'c1', score: 0.9 },
  ]);
  expect(calls[2]).toEqual({
    command: 'rag_index_search',
    args: { query: [1, 0], topK: 3 },
  });
  await expect(index.status()).resolves.toBeDefined();
  const failing = createTauriVectorIndex({
    invoke: (async () => {
      throw { code: 'STATE_INVALID', message: '坏了' };
    }) as never,
    fs,
  });
  await expect(failing.search({ vector: [1], topK: 1 })).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
});

test('Tauri 向量索引：load 读取磁盘索引，缺失/坏数据返回 null', async () => {
  const { fs, files } = fakeFs();
  const invoke = (async () => null) as never;
  const index = createTauriVectorIndex({ invoke, fs });
  expect(await index.load()).toBeNull();

  // 写入合法磁盘文件
  const vectors = Float32Array.from([1, 0]);
  const bytes = new Uint8Array(vectors.buffer);
  files.set('.touchstone/index/manifest.json', JSON.stringify({ ...manifest, fingerprint: 'fp' }));
  files.set('.touchstone/index/chunks.jsonl', `${JSON.stringify(chunks[0])}\n`);
  files.set('.touchstone/index/vectors.bin', bytes);
  const fsWithStat: FsPort = {
    ...fs,
    async stat() {
      return { exists: true, isFile: true, isDir: false, size: 1 };
    },
  } as unknown as FsPort;
  const loader = createTauriVectorIndex({ invoke, fs: fsWithStat });
  const data = await loader.load();
  expect(data?.chunks).toHaveLength(1);
  expect(Array.from(data?.vectors ?? [])).toEqual([1, 0]);

  // manifest 非法 → null
  files.set('.touchstone/index/manifest.json', JSON.stringify({ version: 2 }));
  expect(await loader.load()).toBeNull();
  // 向量长度不符 → null
  files.set('.touchstone/index/manifest.json', JSON.stringify({ ...manifest, fingerprint: 'fp' }));
  files.set('.touchstone/index/vectors.bin', new Uint8Array(4));
  expect(await loader.load()).toBeNull();
  // 读文件抛错 → null
  const broken = createTauriVectorIndex({
    invoke,
    fs: {
      ...fsWithStat,
      readText: async () => {
        throw new Error('io');
      },
    } as FsPort,
  });
  expect(await broken.load()).toBeNull();
});

test('Tauri 向量索引：暂存目录创建失败转成领域错误，内存指纹稳定', async () => {
  const { fs } = fakeFs();
  const invoke = async (command: string) => {
    if (command === 'fs_ensure_dir') throw new Error('denied');
    return null;
  };
  const index = createTauriVectorIndex({ invoke: invoke as never, fs });
  await expect(
    index.commit({ manifest, chunks, vectors: new Float32Array([1, 0]) }),
  ).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  expect(memoryFingerprint(chunks, 1)).toMatch(/^[0-9a-f]{16}$/);
});
