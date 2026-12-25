import { expect, test } from 'vitest';
import { createKernelKeywordIndex, createMemoryVectorIndex } from '@adapters';
import { chunkDocument } from '@kernel';
import type { RagChunk, RagManifestDoc } from '@kernel';
import type { EmbeddingPort, RetrievalSettings } from '@ports';
import { createRetrievalService } from './retrieval-service';

async function setup() {
  const chunks: RagChunk[] = [
    ...chunkDocument({
      docId: 'doc-a',
      noteId: 'na',
      title: '备份策略.md',
      text: '# 备份\n\n每周做一次全量备份，保留 30 天。',
      minChars: 1,
      overlap: 0,
    }),
    ...chunkDocument({
      docId: 'doc-b',
      noteId: 'nb',
      title: '恢复演练.md',
      text: '# 恢复\n\n每季度做一次恢复演练。',
      minChars: 1,
      overlap: 0,
    }),
  ];
  const docs: RagManifestDoc[] = [
    {
      docId: 'doc-a',
      noteId: 'na',
      title: '备份策略.md',
      contentHash: 'ha',
      chunks: 1,
      tombstone: false,
    },
    {
      docId: 'doc-b',
      noteId: 'nb',
      title: '恢复演练.md',
      contentHash: 'hb',
      chunks: 1,
      tombstone: false,
    },
  ];
  const vectorIndex = createMemoryVectorIndex();
  await vectorIndex.commit({
    manifest: {
      version: 1,
      indexVersion: '1',
      model: 'm',
      dim: 2,
      chunkCount: 2,
      docCount: 2,
      builtAt: 't',
      fingerprint: '',
      docs,
    },
    chunks,
    vectors: Float32Array.from([1, 0, 0, 1]),
  });
  const calls: string[][] = [];
  const embedding: EmbeddingPort = {
    async embed({ texts }) {
      calls.push([...texts]);
      return {
        vectors: texts.map((text) => (text.includes('恢复') ? [0, 1] : [1, 0])),
        model: 'm',
        dim: 2,
      };
    },
  };
  const settings: RetrievalSettings = {
    topK: 5,
    pool: 10,
    minScore: 0,
    rerank: false,
    budgetChars: 5000,
    maxSubQueries: 3,
  };
  return { chunks, vectorIndex, embedding, calls, settings };
}

test('多面查询拆子查询，并对章节补充候选使用标题/章节元数据重排', async () => {
  const d = await setup();
  const calls: Array<{ query: string; documents: string[] }> = [];
  const service = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: d.vectorIndex,
    keyword: createKernelKeywordIndex(),
    rerank: {
      rerank: async ({ query, documents }) => {
        calls.push({ query, documents: [...documents] });
        return documents.map((_doc, index) => ({ index, score: 0.9 - index * 0.01 }));
      },
    },
    settings: () => ({ ...d.settings, rerank: true }),
  });
  const outcome = await service.search('备份策略和恢复演练各自的重点是什么？');
  expect(outcome.no_evidence).toBe(false);
  expect(outcome.hits.length).toBeGreaterThan(0);
  expect(d.calls[0]).toEqual([
    '备份策略和恢复演练各自的重点是什么？',
    '备份策略的重点是什么',
    '恢复演练的重点是什么',
  ]);
  expect(calls.length).toBeGreaterThanOrEqual(5);
  expect(calls[0]!.documents.some((doc) => doc.startsWith('备份策略.md\n备份\n'))).toBe(false);
  expect(
    calls.some((call) => call.documents.some((doc) => doc.startsWith('备份策略.md\n备份\n'))),
  ).toBe(true);
});

test('章节补充重排失败或返回 null 时忽略补充，不阻断基础重排结果', async () => {
  const d = await setup();
  let callCount = 0;
  const failing = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: d.vectorIndex,
    keyword: createKernelKeywordIndex(),
    rerank: {
      rerank: async ({ documents }) => {
        callCount += 1;
        if (callCount > 3) throw new Error('supp boom');
        return documents.map((_doc, index) => ({ index, score: 0.9 - index * 0.01 }));
      },
    },
    settings: () => ({ ...d.settings, rerank: true }),
  });
  const outcome = await failing.search('备份策略和恢复演练各自的重点是什么？');
  expect(outcome.no_evidence).toBe(false);
  expect(outcome.warnings.some((warning) => warning.includes('章节补充重排失败'))).toBe(true);

  let nullCount = 0;
  const nulling = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: d.vectorIndex,
    keyword: createKernelKeywordIndex(),
    rerank: {
      rerank: async ({ documents }) => {
        nullCount += 1;
        if (nullCount > 3) return null;
        return documents.map((_doc, index) => ({ index, score: 0.9 - index * 0.01 }));
      },
    },
    settings: () => ({ ...d.settings, rerank: true }),
  });
  const second = await nulling.search('备份策略和恢复演练各自的重点是什么？');
  expect(second.no_evidence).toBe(false);
  expect(second.hits.length).toBeGreaterThan(0);
});

test('零向量查询与越界重排索引安全降级', async () => {
  const d = await setup();
  const zeroEmbedding: EmbeddingPort = {
    async embed({ texts }) {
      return { vectors: texts.map(() => [0, 0]), model: 'm', dim: 2 };
    },
  };
  const withValid = createRetrievalService({
    embedding: zeroEmbedding,
    vectorIndex: d.vectorIndex,
    keyword: createKernelKeywordIndex(),
    rerank: {
      rerank: async ({ documents }) => [
        ...documents.map((_doc, index) => ({ index, score: 0.8 })),
        { index: 99, score: 0.99 },
      ],
    },
    settings: () => ({ ...d.settings, rerank: true }),
  });
  expect((await withValid.search('备份策略是什么')).no_evidence).toBe(false);
  const onlyBogus = createRetrievalService({
    embedding: zeroEmbedding,
    vectorIndex: d.vectorIndex,
    keyword: createKernelKeywordIndex(),
    rerank: { rerank: async () => [{ index: 99, score: 0.99 }] },
    settings: () => ({ ...d.settings, rerank: true }),
  });
  expect((await onlyBogus.search('备份策略是什么')).hits.length).toBeGreaterThan(0);
});

test('向量维度缺失时跳过章节补充', async () => {
  const d = await setup();
  const service = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: {
      ...d.vectorIndex,
      load: async () => {
        const data = await d.vectorIndex.load();
        return data
          ? { ...data, vectors: new Float32Array(0), manifest: { ...data.manifest, dim: 0 } }
          : null;
      },
    },
    keyword: createKernelKeywordIndex(),
    rerank: {
      rerank: async ({ documents }) =>
        documents.map((_doc, index) => ({ index, score: 0.9 - index * 0.01 })),
    },
    settings: () => ({ ...d.settings, rerank: true }),
  });
  const outcome = await service.search('备份策略和恢复演练各自的重点是什么？');
  expect(outcome.hits.length).toBeGreaterThan(0);
});
