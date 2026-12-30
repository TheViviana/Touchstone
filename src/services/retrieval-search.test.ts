import { expect, test } from 'vitest';
import { createKernelKeywordIndex, createMemoryVectorIndex } from '@adapters';
import { FAST_FLOOR, chunkDocument } from '@kernel';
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

// REG-025：不显式设 rankMode 时默认快排。
test('默认排序模式就是快排：不配 rankMode 也走特征融合', async () => {
  const d = await setup();
  // 假嵌入让「演练」对 doc-a 的相似度更高；标题/章节与 BM25 站在 doc-b 这边。
  const biased: EmbeddingPort = {
    async embed({ texts }) {
      return { vectors: texts.map(() => [0.8, 0.6]), model: 'm', dim: 2 };
    },
  };
  const withBias = createRetrievalService({
    embedding: biased,
    vectorIndex: d.vectorIndex,
    keyword: createKernelKeywordIndex(),
    settings: () => ({ ...d.settings, rankMode: 'fast' }),
  });
  const outcome = await withBias.search('演练');
  expect(outcome.hits[0]?.doc).toBe('恢复演练.md');
  expect(outcome.hits.every((hit) => (hit.score ?? 0) >= 0 && (hit.score ?? 0) <= 1)).toBe(true);
});

// REG-026：快排分数必须是 0..1，全部低于地板时弃答。
test('快排地板挡住所有弱命中时弃答，不把噪声塞进上下文', async () => {
  const d = await setup();
  const zeroEmbedding: EmbeddingPort = {
    async embed({ texts }) {
      return { vectors: texts.map(() => [0, 0]), model: 'm', dim: 2 };
    },
  };
  const service = createRetrievalService({
    embedding: zeroEmbedding,
    vectorIndex: d.vectorIndex,
    keyword: createKernelKeywordIndex(),
    settings: () => ({ ...d.settings, rankMode: 'fast' }),
  });
  const outcome = await service.search('zzz qqq');
  expect(outcome.hits).toEqual([]);
  expect(outcome.no_evidence).toBe(true);
  expect(['below-threshold', 'no-hit']).toContain(outcome.abstain_reason);
});

// REG-027：同文档配额。
test('快排同文档配额：前 K 个位子优先分给不同文档，位子没满才回填同文档块', async () => {
  const chunk = (id: string, docId: string, title: string, text: string): RagChunk => ({
    id,
    docId,
    noteId: null,
    title,
    section: '',
    text,
    start: 0,
    end: text.length,
    ordinal: 0,
    hash: id,
  });
  const chunks = [
    chunk('a1', 'doc-a', '备份策略.md', '备份 备份 保留 30 天'),
    chunk('a2', 'doc-a', '备份策略.md', '备份 增量 每周'),
    chunk('a3', 'doc-a', '备份策略.md', '备份 归档 冷存储'),
    chunk('b1', 'doc-b', '恢复演练.md', '备份 恢复 演练'),
  ];
  const vectorIndex = createMemoryVectorIndex();
  await vectorIndex.commit({
    manifest: {
      version: 1,
      indexVersion: '1',
      model: 'm',
      dim: 2,
      chunkCount: chunks.length,
      docCount: 2,
      builtAt: 't',
      fingerprint: '',
      docs: [
        {
          docId: 'doc-a',
          noteId: null,
          title: '备份策略.md',
          contentHash: 'ha',
          chunks: 3,
          tombstone: false,
        },
        {
          docId: 'doc-b',
          noteId: null,
          title: '恢复演练.md',
          contentHash: 'hb',
          chunks: 1,
          tombstone: false,
        },
      ],
    },
    chunks,
    vectors: Float32Array.from(chunks.flatMap(() => [1, 0])),
  });
  const service = createRetrievalService({
    embedding: {
      async embed({ texts }) {
        return { vectors: texts.map(() => [1, 0]), model: 'm', dim: 2 };
      },
    },
    vectorIndex,
    keyword: createKernelKeywordIndex(),
    settings: () => ({ ...setupSettings(), topK: 3, rankMode: 'fast' }),
  });
  const outcome = await service.search('备份');
  expect(outcome.hits).toHaveLength(3);
  const docs = outcome.hits.map((hit) => hit.doc);
  expect(docs.filter((doc) => doc === '备份策略.md')).toHaveLength(2);
  expect(docs).toContain('恢复演练.md');
});

function setupSettings(): RetrievalSettings {
  return { topK: 5, pool: 10, minScore: 0, rerank: false, budgetChars: 5000, maxSubQueries: 3 };
}

// REG-029：未进重排池的命中只保留双路都召回的，单路偶然命中不得直接进上下文。
test('重排模式下 extra 只保留双路召回命中', async () => {
  const chunk = (id: string, docId: string, title: string, text: string): RagChunk => ({
    id,
    docId,
    noteId: null,
    title,
    section: '',
    text,
    start: 0,
    end: text.length,
    ordinal: 0,
    hash: id,
  });
  const chunks = [
    chunk('a1', 'doc-a', '备份策略.md', '备份 保留 30 天'),
    chunk('b1', 'doc-b', '恢复演练.md', '备份 恢复 演练'),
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
      docs: [
        {
          docId: 'doc-a',
          noteId: null,
          title: '备份策略.md',
          contentHash: 'ha',
          chunks: 1,
          tombstone: false,
        },
        {
          docId: 'doc-b',
          noteId: null,
          title: '恢复演练.md',
          contentHash: 'hb',
          chunks: 1,
          tombstone: false,
        },
      ],
    },
    chunks,
    vectors: Float32Array.from([1, 0, 0, 1]),
  });
  const service = createRetrievalService({
    embedding: {
      async embed({ texts }) {
        return { vectors: texts.map(() => [1, 0]), model: 'm', dim: 2 };
      },
    },
    vectorIndex,
    keyword: createKernelKeywordIndex(),
    rerank: {
      // 只给第一条候选打分，doc-b 落进 extra 区。
      rerank: async ({ documents }) => (documents.length > 0 ? [{ index: 0, score: 0.9 }] : []),
    },
    settings: () => ({ ...setupSettings(), rerank: true }),
  });
  const outcome = await service.search('备份');
  const docs = outcome.hits.map((hit) => hit.doc);
  expect(docs).toContain('备份策略.md');
  expect(docs).not.toContain('恢复演练.md');
});

// REG-032：标识符查询经扩展词项召回代码块；标题/章节覆盖使用同一套扩展词项。
test('标识符查询能召回代码块，标题与章节覆盖使用扩展词项', async () => {
  const chunk = (
    id: string,
    docId: string,
    title: string,
    section: string,
    text: string,
  ): RagChunk => ({
    id,
    docId,
    noteId: null,
    title,
    section,
    text,
    start: 0,
    end: text.length,
    ordinal: 0,
    hash: id,
  });
  const makeIndex = async (chunks: RagChunk[]) => {
    const vectorIndex = createMemoryVectorIndex();
    await vectorIndex.commit({
      manifest: {
        version: 1,
        indexVersion: '1',
        model: 'm',
        dim: 2,
        chunkCount: chunks.length,
        docCount: chunks.length,
        builtAt: 't',
        fingerprint: '',
        docs: chunks.map((item) => ({
          docId: item.docId,
          noteId: null,
          title: item.title,
          contentHash: item.hash,
          chunks: 1,
          tombstone: false,
        })),
      },
      chunks,
      vectors: Float32Array.from(chunks.flatMap(() => [1, 0])),
    });
    return vectorIndex;
  };
  const embedding: EmbeddingPort = {
    async embed({ texts }) {
      return { vectors: texts.map(() => [1, 0]), model: 'm', dim: 2 };
    },
  };

  const code = chunk('code', 'doc-code', '命令参考.md', '', 'const remote = await git.lsRemote();');
  const other = chunk('other', 'doc-other', '其他.md', '', '无关内容');
  const recall = createRetrievalService({
    embedding,
    vectorIndex: await makeIndex([code, other]),
    keyword: createKernelKeywordIndex(),
    settings: () => ({ ...setupSettings(), topK: 2, rankMode: 'fast' }),
  });
  const recalled = await recall.search('lsRemote');
  expect(recalled.hits[0]?.doc).toBe('命令参考.md');
  expect(recalled.hits.some((hit) => hit.text.includes('lsRemote'))).toBe(true);

  const titleHit = chunk(
    'meta-title',
    'doc-meta-title',
    '同步 set_tags 指南.md',
    '其他',
    '普通说明',
  );
  const sectionHit = chunk(
    'meta-section',
    'doc-meta-section',
    '其他.md',
    'lsRemote 用法',
    '普通说明',
  );
  const noKeyword = { build: () => undefined, search: () => [] };
  const coverage = createRetrievalService({
    embedding,
    vectorIndex: await makeIndex([titleHit, sectionHit]),
    keyword: noKeyword,
    settings: () => ({ ...setupSettings(), topK: 2, rankMode: 'fast' }),
  });
  expect((await coverage.search('setTags')).hits[0]?.doc).toBe('同步 set_tags 指南.md');
  expect((await coverage.search('ls_remote')).hits[0]?.doc).toBe('其他.md');
});

// REG-034：辅助上下文只来自主命中已覆盖文档，不改变 hits 的 topK 文档语义；ADR 0077 起每篇至多 2 块。
test('快排辅助上下文：同章节相邻优先、次块章节多样、只来自入选文档且受预算约束', async () => {
  const makeChunk = (
    id: string,
    docId: string,
    title: string,
    section: string,
    text: string,
    ordinal: number,
  ): RagChunk => ({
    id,
    docId,
    noteId: null,
    title,
    section,
    text,
    start: 0,
    end: text.length,
    ordinal,
    hash: id,
  });
  const chunks = [
    makeChunk('a0', 'doc-a', '备份.md', '备份 / 策略', '每周全量备份', 0),
    makeChunk('a1', 'doc-a', '备份.md', '备份 / 策略', `备份${'甲'.repeat(98)}`, 1),
    makeChunk('a2', 'doc-a', '备份.md', '备份 / 清理', '归档冷存储', 2),
    makeChunk('b0', 'doc-b', '恢复.md', '恢复 / 流程', '定期恢复演练', 0),
    makeChunk('b1', 'doc-b', '恢复.md', '恢复 / 演练', `恢复演练${'乙'.repeat(95)}`, 1),
    makeChunk('c0', 'doc-c', '其他.md', '其他', '备份无关文档', 0),
  ];
  const vectorIndex = createMemoryVectorIndex();
  await vectorIndex.commit({
    manifest: {
      version: 1,
      indexVersion: '1',
      model: 'm',
      dim: 2,
      chunkCount: chunks.length,
      docCount: 3,
      builtAt: 't',
      fingerprint: '',
      docs: ['doc-a', 'doc-b', 'doc-c'].map((docId, index) => ({
        docId,
        noteId: null,
        title: `${docId}.md`,
        contentHash: docId,
        chunks: index === 0 ? 3 : index === 1 ? 2 : 1,
        tombstone: false,
      })),
    },
    chunks,
    vectors: Float32Array.from([
      1, 0, 0.8, 0.6, 0.9, 0.43589, 0.95, 0.31225, 0.85, 0.52678, 0.7, 0.71414,
    ]),
  });
  const embedding: EmbeddingPort = {
    async embed({ texts }) {
      return { vectors: texts.map(() => [1, 0]), model: 'm', dim: 2 };
    },
  };
  const serviceFor = (budgetChars: number) =>
    createRetrievalService({
      embedding,
      vectorIndex,
      keyword: createKernelKeywordIndex(),
      settings: () => ({ ...setupSettings(), topK: 2, budgetChars, rankMode: 'fast', pool: 2 }),
    });
  const full = await serviceFor(5000).search('备份 恢复');
  expect(full.hits).toHaveLength(2);
  const hitDocs = new Set(full.hits.map((hit) => hit.doc));
  expect(hitDocs).toEqual(new Set(['备份.md', '恢复.md']));
  const auxiliary = full.auxiliary_hits ?? [];
  expect(new Set(auxiliary.map((hit) => hit.chunk_id))).toEqual(new Set(['a1', 'a2', 'b1']));
  expect(auxiliary.every((hit) => hitDocs.has(hit.doc))).toBe(true);
  expect(auxiliary.every((hit) => (hit.score ?? 0) >= FAST_FLOOR)).toBe(true);
  expect(new Set(auxiliary.map((hit) => hit.chunk_id)).size).toBe(auxiliary.length);
  expect(auxiliary.some((hit) => full.hits.some((main) => main.chunk_id === hit.chunk_id))).toBe(
    false,
  );
  expect(auxiliary.some((hit) => hit.chunk_id === 'c0')).toBe(false);

  const tight = await serviceFor(150).search('备份 恢复');
  expect(tight.hits.map((hit) => hit.doc)).toEqual(full.hits.map((hit) => hit.doc));
  const tightAux = tight.auxiliary_hits ?? [];
  expect(tightAux.map((hit) => hit.chunk_id)).toEqual(['a1', 'a2']);
  expect(tightAux.reduce((sum, hit) => sum + hit.text.length, 0)).toBeLessThanOrEqual(150);
});

test('locale=en 时重排降级 warning 为英文', async () => {
  const d = await setup();
  const service = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: d.vectorIndex,
    keyword: createKernelKeywordIndex(),
    rerank: {
      rerank: async () => {
        throw new Error('boom');
      },
    },
    settings: () => ({ ...d.settings, rerank: true }),
    locale: 'en',
  });
  const outcome = await service.search('备份策略是什么');
  expect(outcome.warnings).toContain('Rerank failed; fell back to RRF scores: boom');
});
