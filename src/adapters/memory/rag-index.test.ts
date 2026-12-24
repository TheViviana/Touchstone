import { expect, test } from 'vitest';
import { chunkDocument } from '@kernel';
import type { RagManifestDoc } from '@kernel';
import { createEmptyVectorStatus, createMemoryVectorIndex } from './rag-index';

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

function manifest() {
  return {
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
}

test('内存向量索引：空状态与提交后的状态/加载', async () => {
  const index = createMemoryVectorIndex({ strategy: 'custom-strategy' });
  expect((await index.status()).chunks).toBe(0);
  expect((await index.status()).strategy).toBe('custom-strategy');
  expect(await index.load()).toBeNull();
  expect(await index.search({ vector: [1, 0], topK: 5 })).toEqual([]);

  const status = await index.commit({
    manifest: manifest(),
    chunks,
    vectors: Float32Array.from([1, 0]),
  });
  expect(status.chunks).toBe(1);
  expect(status.dim).toBe(2);
  expect(status.loadedFp).toHaveLength(16);
  expect(status.drift).toBe(false);
  expect((await index.reload()).chunks).toBe(1);
  const data = await index.load();
  expect(data?.chunks[0]!.id).toBe(chunks[0]!.id);
  expect(data?.manifest.fingerprint).toBe(status.loadedFp ? data?.manifest.fingerprint : '');
});

test('内存向量索引：余弦近邻、等分按位置稳定、校验 topK 与维度', async () => {
  const index = createMemoryVectorIndex();
  const twoChunks = [...chunks, { ...chunks[0]!, id: 'second', ordinal: 1 }];
  await index.commit({
    manifest: { ...manifest(), chunkCount: 2, docs: [{ ...docs[0]!, chunks: 2 }] },
    chunks: twoChunks,
    vectors: Float32Array.from([1, 0, 0, 1]),
  });
  const hits = await index.search({ vector: [0, 1], topK: 2 });
  expect(hits.map((hit) => hit.chunkId)).toEqual(['second', chunks[0]!.id]);
  expect(hits[0]!.score).toBeCloseTo(1);
  await expect(index.search({ vector: [1, 0], topK: 0 })).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  await expect(index.search({ vector: [1, 0], topK: 201 })).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  await expect(index.search({ vector: [1], topK: 1 })).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
});

test('内存向量索引：提交校验失败不覆盖旧索引', async () => {
  const index = createMemoryVectorIndex();
  await index.commit({ manifest: manifest(), chunks, vectors: Float32Array.from([1, 0]) });
  const before = await index.status();
  await expect(
    index.commit({ manifest: manifest(), chunks, vectors: Float32Array.from([1]) }),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(
    index.commit({
      manifest: { ...manifest(), chunkCount: 2, docs: [{ ...docs[0]!, chunks: 2 }] },
      chunks,
      vectors: Float32Array.from([1, 0]),
    }),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(
    index.commit({
      manifest: { ...manifest(), version: 2 as unknown as 1 },
      chunks,
      vectors: Float32Array.from([1, 0]),
    }),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
  expect(await index.status()).toEqual(before);
});

test('内存向量索引：未提交时重载返回空状态，空状态工厂可独立复用', async () => {
  const index = createMemoryVectorIndex({ strategy: 'custom' });
  const reloaded = await index.reload();
  expect(reloaded).toMatchObject({ chunks: 0, strategy: 'custom', lastError: null });
  expect(createEmptyVectorStatus().chunks).toBe(0);
});
