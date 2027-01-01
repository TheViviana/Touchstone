import { expect, test, vi } from 'vitest';
import { createKernelKeywordIndex, createMemoryVectorIndex } from '@adapters';
import { chunkDocument } from '@kernel';
import type { RagChunk, RagManifestDoc } from '@kernel';
import type { EmbeddingPort, RetrievalSettings } from '@ports';
import { createRetrievalService } from './retrieval-service';

const QUESTION_EN = 'In ProGit, can git archive leave a subdirectory out of the archive?';
const TRANSLATED_ZH = '在 ProGit 里，git archive 能把某个目录排除在归档之外吗？';

async function setup(overrides: Partial<RetrievalSettings> = {}) {
  const chunks: RagChunk[] = [
    ...chunkDocument({
      docId: 'doc-en',
      noteId: 'n-en',
      title: 'GitArchive.md',
      text: '# Archive\n\nUse git archive to export everything.',
      minChars: 1,
      overlap: 0,
    }),
    ...chunkDocument({
      docId: 'doc-zh',
      noteId: 'n-zh',
      title: '自定义.md',
      text: '# 自定义\n\n这个属性可以把某个目录排除在归档之外。',
      minChars: 1,
      overlap: 0,
    }),
  ];
  const docs: RagManifestDoc[] = [
    {
      docId: 'doc-en',
      noteId: 'n-en',
      title: 'GitArchive.md',
      contentHash: 'h-en',
      chunks: 1,
      tombstone: false,
    },
    {
      docId: 'doc-zh',
      noteId: 'n-zh',
      title: '自定义.md',
      contentHash: 'h-zh',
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
  const embedCalls: string[][] = [];
  const embedding: EmbeddingPort = {
    async embed({ texts }) {
      embedCalls.push([...texts]);
      return {
        vectors: texts.map((text) => (text.includes('排除') ? [0, 1] : [1, 0])),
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
    ...overrides,
  };
  const translateQuery = vi.fn<(text: string, target: string) => Promise<string | null>>(
    async () => TRANSLATED_ZH,
  );
  const service = createRetrievalService({
    embedding,
    vectorIndex,
    keyword: createKernelKeywordIndex(),
    settings: () => settings,
    engine: () => 'builtin',
    model: 'm',
    translateQuery,
  });
  return { service, translateQuery, embedCalls };
}

test('crossLingual 关闭（缺省）时英文问句不调用 translateQuery，行为与旧路径一致', async () => {
  const d = await setup();
  const outcome = await d.service.search(QUESTION_EN);
  expect(d.translateQuery).not.toHaveBeenCalled();
  expect(d.embedCalls).toEqual([[QUESTION_EN]]);
  expect(outcome.hits.map((hit) => hit.doc)).toEqual(['GitArchive.md']);
  expect(outcome.variants).toEqual([{ query: QUESTION_EN, source: 'primary' }]);
  expect(outcome.translateMs).toBeUndefined();
  expect(outcome.trace.map((item) => item.variant)).toEqual(['primary']);
});

test('crossLingual 开启时英文问句追加中文子查询，中文文档进入命中并标注来源', async () => {
  const d = await setup({ crossLingual: true });
  const outcome = await d.service.search(QUESTION_EN);
  expect(d.translateQuery).toHaveBeenCalledTimes(1);
  expect(d.translateQuery).toHaveBeenCalledWith(QUESTION_EN, '中文');
  // 一次批量嵌入：原问句在前，中文译文作为 secondary 变体在后。
  expect(d.embedCalls).toEqual([[QUESTION_EN, TRANSLATED_ZH]]);
  expect(outcome.variants).toEqual([
    { query: QUESTION_EN, source: 'primary' },
    { query: TRANSLATED_ZH, source: 'cross-lingual' },
  ]);
  expect(typeof outcome.translateMs).toBe('number');
  expect(outcome.warnings).toEqual([]);
  const docs = outcome.hits.map((hit) => hit.doc);
  expect(docs).toContain('GitArchive.md');
  expect(docs).toContain('自定义.md');
  expect(outcome.trace.find((item) => item.doc === '自定义.md')?.variant).toBe('cross-lingual');
  expect(outcome.trace.find((item) => item.doc === 'GitArchive.md')?.variant).toBe('primary');
});

test('crossLingual 开启但问句是中文时不触发翻译', async () => {
  const d = await setup({ crossLingual: true });
  const outcome = await d.service.search('自定义里怎么排除某个目录？');
  expect(d.translateQuery).not.toHaveBeenCalled();
  expect(outcome.variants?.every((item) => item.source !== 'cross-lingual')).toBe(true);
  expect(outcome.translateMs).toBeUndefined();
});

test('翻译异常时降级为旧路径并记录 warning（按请求 locale 出文案）', async () => {
  const d = await setup({ crossLingual: true });
  d.translateQuery.mockRejectedValueOnce(new Error('翻译服务超时'));
  const outcome = await d.service.search(QUESTION_EN, { locale: 'en' });
  expect(outcome.hits.map((hit) => hit.doc)).toEqual(['GitArchive.md']);
  expect(outcome.variants).toEqual([{ query: QUESTION_EN, source: 'primary' }]);
  expect(outcome.warnings).toEqual([
    'Cross-lingual Chinese sub-query failed; continued with the original query: 翻译服务超时',
  ]);
  expect(typeof outcome.translateMs).toBe('number');
});

test('译文为空（超时降级返回 null）时同样走旧路径并记录 warning', async () => {
  const d = await setup({ crossLingual: true });
  d.translateQuery.mockResolvedValueOnce(null);
  const outcome = await d.service.search(QUESTION_EN);
  expect(outcome.hits.map((hit) => hit.doc)).toEqual(['GitArchive.md']);
  expect(outcome.variants).toEqual([{ query: QUESTION_EN, source: 'primary' }]);
  expect(outcome.warnings).toEqual(['跨语言中文子查询未得到译文，已按原查询继续']);
});

test('译文不含中文（无法并入变体）时静默保持原计划，不产生误告警或重复变体', async () => {
  const d = await setup({ crossLingual: true });
  d.translateQuery.mockResolvedValueOnce(QUESTION_EN);
  const outcome = await d.service.search(QUESTION_EN);
  expect(outcome.variants).toEqual([{ query: QUESTION_EN, source: 'primary' }]);
  expect(outcome.warnings).toEqual([]);
  expect(outcome.hits.map((hit) => hit.doc)).toEqual(['GitArchive.md']);
});

test('翻译抛非 Error 值时 reason 仍以字符串记入 warning', async () => {
  const d = await setup({ crossLingual: true });
  d.translateQuery.mockRejectedValueOnce('connection reset');
  const outcome = await d.service.search(QUESTION_EN);
  expect(outcome.warnings).toEqual(['跨语言中文子查询生成失败，已按原查询继续：connection reset']);
});
