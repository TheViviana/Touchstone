import { expect, test, vi } from 'vitest';
import { createMemoryVectorIndex, createKernelKeywordIndex } from '@adapters';
import { chunkDocument } from '@kernel';
import type { RagChunk, RagManifestDoc } from '@kernel';
import type { EmbeddingPort, RetrievalSettings } from '@ports';
import {
  createBuiltinCitationSource,
  createBuiltinRagBundle,
  createRetrievalService,
} from './retrieval-service';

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
  const keyword = createKernelKeywordIndex();
  const settings: { value: RetrievalSettings } = {
    value: { topK: 5, pool: 10, minScore: 0, rerank: false, budgetChars: 5000, maxSubQueries: 3 },
  };
  return { chunks, vectorIndex, embedding, keyword, settings, calls };
}

function makeService(d: Awaited<ReturnType<typeof setup>>, engine: 'builtin' | 'off' = 'builtin') {
  return createRetrievalService({
    embedding: d.embedding,
    vectorIndex: d.vectorIndex,
    keyword: d.keyword,
    settings: () => d.settings.value,
    engine: () => engine,
    model: 'm',
    now: () => 100,
  });
}

test('混合检索：向量 + BM25 融合，命中带来源与融合分，trace 可观测', async () => {
  const d = await setup();
  const service = makeService(d);
  const outcome = await service.search('备份');
  expect(outcome.no_evidence).toBe(false);
  expect(outcome.hits[0]!.doc).toBe('备份策略.md');
  expect(outcome.hits[0]!.sources).toContain('vector');
  expect(outcome.hits[0]!.sources).toContain('bm25');
  expect(outcome.hits[0]!.rr_score).toBeGreaterThan(0);
  expect(outcome.trace[0]!.chunk_id).toBe(outcome.hits[0]!.chunk_id);
  expect(outcome.elapsedMs).toBe(0);

  // 第二次检索复用缓存，不重新 build 关键词索引
  const second = await service.search('恢复演练', { topK: 1 });
  expect(second.hits).toHaveLength(1);
  expect(second.hits[0]!.doc).toBe('恢复演练.md');
});

test('混合检索按 RRF 排序：纯 BM25 命中不得用原始分数量纲压过双路命中', async () => {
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
    chunk('a', 'doc-a', 'A.md', '备份 备份 备份 备份 备份'),
    chunk('b', 'doc-b', 'B.md', '备份 恢复 演练'),
    chunk('c', 'doc-c', 'C.md', '其他内容'),
  ];
  const vectorIndex = createMemoryVectorIndex();
  await vectorIndex.commit({
    manifest: {
      version: 1,
      indexVersion: '1',
      model: 'm',
      dim: 2,
      chunkCount: 3,
      docCount: 3,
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
    vectors: Float32Array.from([0, 1, 1, 0, 0.8, 0.6]),
  });
  const service = createRetrievalService({
    embedding: {
      async embed({ texts }) {
        return {
          vectors: texts.map(() => [0.98, 0.2]),
          model: 'm',
          dim: 2,
        };
      },
    },
    vectorIndex,
    keyword: createKernelKeywordIndex(),
    settings: () => ({
      topK: 5,
      pool: 2,
      minScore: 0,
      rerank: false,
      // 这条用例锁的是 RRF 的名次语义，显式选旧模式，不受默认快排影响。
      rankMode: 'rrf',
      budgetChars: 5000,
      maxSubQueries: 3,
    }),
  });
  const outcome = await service.search('备份');
  // B 同时命中 BM25 与向量，RRF 应排第一；A 只有 BM25（原始分更高）不得反超。
  expect(outcome.hits.map((hit) => hit.doc)).toEqual(['B.md', 'A.md', 'C.md']);
  expect(outcome.hits[0]!.score).toBe(outcome.hits[0]!.rr_score);
});

test('abstain：off、空查询、空索引、无命中、低于阈值', async () => {
  const d = await setup();
  const off = await makeService(d, 'off').search('备份');
  expect(off).toMatchObject({ no_evidence: true, abstain_reason: 'engine-off', hits: [] });
  const emptyQuery = await makeService(d).search('   ');
  expect(emptyQuery.abstain_reason).toBe('no-hit');

  const emptyIndex = createMemoryVectorIndex();
  const emptyService = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: emptyIndex,
    keyword: createKernelKeywordIndex(),
    settings: () => d.settings.value,
  });
  expect((await emptyService.search('备份')).abstain_reason).toBe('empty-index');

  // 有块但 load 返回 null → empty-index
  const ghost = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: {
      ...d.vectorIndex,
      status: async () => ({ ...(await d.vectorIndex.status()), chunks: 3 }),
      load: async () => null,
    },
    keyword: createKernelKeywordIndex(),
    settings: () => d.settings.value,
  });
  expect((await ghost.search('备份')).abstain_reason).toBe('empty-index');

  d.settings.value = { ...d.settings.value, minScore: 1.01 };
  const below = await makeService(d).search('备份');
  expect(below.abstain_reason).toBe('below-threshold');

  const noHit = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: {
      ...d.vectorIndex,
      status: async () => ({ ...(await d.vectorIndex.status()), loadedFp: 'x' }),
      search: async () => [],
      load: async () => {
        const data = await d.vectorIndex.load();
        return data ? { ...data, chunks: [] } : null;
      },
    },
    keyword: createKernelKeywordIndex(),
    settings: () => d.settings.value,
  });
  // 缓存命中时 chunks 为空 → empty-index；再构造无命中场景
  expect((await noHit.search('备份')).no_evidence).toBe(true);
});

test('多子查询与嵌入条数不一致', async () => {
  const d = await setup();
  const service = makeService(d);
  await service.search('备份策略？恢复演练');
  expect(d.calls[0]).toEqual(['备份策略', '恢复演练']);

  const bad = createRetrievalService({
    embedding: {
      embed: async () => ({ vectors: [[1, 0]], model: 'm', dim: 2 }),
    },
    vectorIndex: d.vectorIndex,
    keyword: d.keyword,
    settings: () => d.settings.value,
  });
  await expect(bad.search('备份？恢复')).rejects.toMatchObject({ code: 'RAG_VERIFY_FAILED' });
});

test('重排成功改序；返回 null 或抛错时降级回 RRF 并记录 warning', async () => {
  const d = await setup();
  const reranked = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: d.vectorIndex,
    keyword: d.keyword,
    rerank: {
      rerank: async ({ documents }) =>
        documents.map((_doc, index) => ({ index, score: 1 - index * 0.1 })).reverse(),
    },
    settings: () => ({ ...d.settings.value, rerank: true }),
  });
  const outcome = await reranked.search('备份 恢复');
  expect(outcome.hits[0]!.sources).toContain('rerank');

  const nullRerank = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: d.vectorIndex,
    keyword: d.keyword,
    rerank: { rerank: async () => null },
    settings: () => ({ ...d.settings.value, rerank: true }),
  });
  const fallback = await nullRerank.search('备份');
  expect(fallback.warnings[0]).toContain('重排不可用');

  const failing = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: d.vectorIndex,
    keyword: d.keyword,
    rerank: {
      rerank: async () => {
        throw new Error('boom');
      },
    },
    settings: () => ({ ...d.settings.value, rerank: true }),
  });
  const degraded = await failing.search('备份');
  expect(degraded.warnings[0]).toContain('重排失败');
  expect(degraded.hits.length).toBeGreaterThan(0);
});

test('上下文预算与 topK 截断；verifyAnswer 映射命中做句级校验', async () => {
  const d = await setup();
  const tiny = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: d.vectorIndex,
    keyword: d.keyword,
    settings: () => ({ ...d.settings.value, topK: 5, budgetChars: 10 }),
  });
  const limited = await tiny.search('备份 恢复');
  expect(limited.hits).toHaveLength(1);

  const service = makeService(d);
  const verified = await service.verifyAnswer({
    answer: '每周做一次全量备份，保留 30 天。',
    query: '备份',
  });
  expect(verified.hits_used).toBeGreaterThan(0);
  expect(['all_traceable', 'partial', 'untraceable']).toContain(verified.verdict);
  const noQuery = await service.verifyAnswer({ answer: '每季度做一次恢复演练。', mode: 'strict' });
  expect(noQuery.mode).toBe('strict');
});

function chatFake(answer = '每周备份 [1]，详见 [2]。') {
  const chat = vi.fn(async () => ({ content: answer }));
  const stream = vi.fn(async function* () {
    yield '每周备份';
    yield ' [1]';
  });
  return { chat, stream, port: { chat, stream } };
}

test('内置引用源：有证据时拼提示词生成并只回传被引用来源；无证据 abstain 不调模型', async () => {
  const d = await setup();
  // 这条用例要两篇候选都留在上下文里，显式用 RRF；快排会按地板裁掉无关文档。
  d.settings.value = { ...d.settings.value, rankMode: 'rrf' };
  const retrieval = makeService(d);
  const chat = chatFake();
  const defaults = { chat: vi.fn(async () => ({ content: 'x' })), stream: chat.stream };
  const source = createBuiltinCitationSource({
    retrieval,
    chat: chat.port,
    systemPrompt: () => '自定义系统提示',
    clock: { now: () => '2026-12-24T00:00:00.000Z' },
  });
  const answer = await source.ask('备份策略', {
    model: 'm1',
    history: [
      { role: 'user', content: ' 历史 ' },
      { role: 'assistant', content: '   ' },
    ],
  });
  expect(answer.answer).toContain('[1]');
  expect(answer.trace_id).toContain('builtin-');
  expect(answer.citations).toHaveLength(2);
  const call = chat.chat.mock.calls[0] as unknown as [
    { messages: Array<{ content: string }>; model?: string },
  ];
  const messages = call[0];
  expect(messages.model).toBe('m1');
  expect(messages.messages[0]!.content).toContain('自定义系统提示');
  expect(messages.messages[0]!.content).not.toContain('只能依据用户提供的参考资料回答');
  expect(messages.messages.some((message) => message.content === '历史')).toBe(true);

  const abstainSource = createBuiltinCitationSource({
    retrieval,
    chat: defaults,
    clock: { now: () => '2026-12-24T00:00:00.000Z' },
  });
  const aborted = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: d.vectorIndex,
    keyword: d.keyword,
    settings: () => d.settings.value,
    engine: () => 'off',
  });
  const refusal = await createBuiltinCitationSource({ retrieval: aborted, chat: defaults }).ask(
    '任意问题',
  );
  expect(refusal.citations).toEqual([]);
  expect(refusal.answer).toContain('检索引擎已关闭');
  expect(defaults.chat).not.toHaveBeenCalled();
  void abstainSource;
});

test('默认系统提示词包含约束，且一次问答只调用模型一次并回传显式与校准引用', async () => {
  const d = await setup();
  d.settings.value = { ...d.settings.value, rankMode: 'rrf' };
  const retrieval = makeService(d);
  const chat = chatFake('每周做一次全量备份 [1]。');
  const source = createBuiltinCitationSource({
    retrieval,
    chat: chat.port,
    clock: { now: () => 't' },
  });
  const answer = await source.ask('备份策略');
  expect(answer.citations.map((citation) => citation.doc)).toEqual(['备份策略.md', '恢复演练.md']);
  expect(chat.chat).toHaveBeenCalledTimes(1);
  const call = chat.chat.mock.calls[0] as unknown as [
    { messages: Array<{ role: string; content: string }> },
  ];
  const system = call[0].messages[0]!;
  expect(system.role).toBe('system');
  for (const rule of [
    '只能依据用户提供的参考资料回答',
    '资料不足时明确说“资料中未提及”',
    '不要用常识或资料外内容补写',
    '必须用用户提问的语言作答',
    '代码标识符、命令、URL、路径和版本号保持原文原样',
    '关键结论优先沿用参考资料中的原句或紧邻原句的措辞',
    '如果资料对同一问题给出多种实现方式',
    '必须全部列出并分别标注来源',
    '每个关键结论句末必须用 [1]、[2] 等编号标注引用',
    '引用优先选择包含原句的原始正文，不优先引用导读、索引或目录',
    '按“原始正文优先、与提问语言一致的版本优先”标注',
    '不得用导读替代原文引用',
    '回答开头先直接明确说“不对”或“不是”',
    '不得在结论中出现与资料相反的句子',
  ]) {
    expect(system.content).toContain(rule);
  }
});

test('内置引用源：流式回调与取消语义；feedback 无副作用', async () => {
  const d = await setup();
  const retrieval = makeService(d);
  const chat = chatFake();
  const source = createBuiltinCitationSource({
    retrieval,
    chat: chat.port,
    clock: { now: () => 't' },
  });
  const deltas: string[] = [];
  const streamed = await source.streamAsk!('备份', {
    onDelta: (text) => deltas.push(text),
    history: [{ role: 'user', content: 'hi' }],
    model: 'm1',
  });
  expect(deltas.join('')).toContain('[1]');
  expect(streamed.answer).toBe('每周备份 [1]');

  const controller = new AbortController();
  controller.abort();
  await expect(
    source.streamAsk!('备份', { signal: controller.signal, onDelta: () => undefined }),
  ).rejects.toMatchObject({ code: 'STATE_INVALID', cause: 'ABORTED' });

  const midAbort = new AbortController();
  const throwingChat = {
    chat: chat.chat,
    stream: async function* () {
      midAbort.abort();
      yield '部分';
      throw new Error('network');
    },
  };
  const aborting = createBuiltinCitationSource({
    retrieval,
    chat: throwingChat,
    clock: { now: () => 't' },
  });
  await expect(
    aborting.streamAsk!('备份', { signal: midAbort.signal, onDelta: () => undefined }),
  ).rejects.toMatchObject({ code: 'STATE_INVALID', cause: 'ABORTED' });

  const failingChat = {
    chat: chat.chat,
    stream: async function* (): AsyncGenerator<string> {
      yield '';
      throw new Error('stream boom');
    },
  };
  const failing = createBuiltinCitationSource({
    retrieval,
    chat: failingChat,
    clock: { now: () => 't' },
  });
  await expect(failing.streamAsk!('备份', { onDelta: () => undefined })).rejects.toThrow(
    'stream boom',
  );
  await expect(source.feedback({ trace_id: 'x' })).resolves.toBeUndefined();
});

test('内置 RAG 聚合：暴露 citation/knowledge/rag 三面且转发正常', async () => {
  const d = await setup();
  const retrieval = makeService(d);
  const chat = chatFake();
  const bundle = createBuiltinRagBundle({
    retrieval,
    chat: chat.port,
    health: async () => ({
      chunks: 2,
      drift: false,
      chunks_file_fp: 'fp',
      loaded_fp: 'fp',
      strategy: 'builtin',
    }),
    docs: async () => ['备份策略.md', '恢复演练.md'],
    reload: async () => ({ reloaded: true, loadedFp: 'fp2' }),
    clock: { now: () => 't' },
  });
  expect((await bundle.knowledgeSource.health()).chunks).toBe(2);
  expect(await bundle.knowledgeSource.docs()).toHaveLength(2);
  expect((await bundle.knowledgeSource.search('备份', { topK: 1 })).length).toBe(1);
  expect(
    (await bundle.knowledgeSource.verifyAnswer({ answer: '每周做一次全量备份。', query: '备份' }))
      .hits_used,
  ).toBeGreaterThan(0);
  expect((await bundle.rag.ask('备份')).answer).toBeTruthy();
  expect((await bundle.rag.streamAsk('备份', {})).answer).toBeTruthy();
  await expect(bundle.rag.verify('备份策略.md')).resolves.toBe(true);
  await expect(bundle.rag.verify('不存在.md')).resolves.toBe(false);
  await expect(bundle.rag.reload()).resolves.toEqual({ ok: true });
  await expect(bundle.rag.feedback({ trace_id: 'x' })).resolves.toBeUndefined();
  expect((await bundle.rag.health()).strategy).toBe('builtin');
  expect(await bundle.rag.docs()).toHaveLength(2);
  expect(
    (await bundle.rag.verifyAnswer({ answer: '每周做一次全量备份。' })).total_sentences,
  ).toBeGreaterThan(0);
  expect((await bundle.rag.search('备份')).length).toBeGreaterThan(0);
  expect(await bundle.citationSource.ask('备份')).toHaveProperty('answer');
});

test('系统提示缺省与历史超过 6 轮截取最近 6 轮', async () => {
  const d = await setup();
  const retrieval = makeService(d);
  const chat = chatFake('无编号引用');
  const source = createBuiltinCitationSource({ retrieval, chat: chat.port });
  const history = Array.from({ length: 8 }, (_value, index) => ({
    role: (index % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
    content: `turn-${index}`,
  }));
  const result = await source.ask('备份', { history });
  const call = chat.chat.mock.calls[0] as unknown as [{ messages: Array<{ content: string }> }];
  const messages = call[0];
  expect(messages.messages[0]!.content).toContain('砚（Touchstone）');
  expect(messages.messages.some((message) => message.content === 'turn-0')).toBe(false);
  expect(messages.messages.some((message) => message.content === 'turn-7')).toBe(true);
  expect(result.citations.length).toBeGreaterThanOrEqual(1);
});

test('内置引用源：本次提示词与长期回忆拼进系统消息', async () => {
  const d = await setup();
  const retrieval = makeService(d);
  const chat = chatFake();
  const source = createBuiltinCitationSource({
    retrieval,
    chat: chat.port,
    clock: { now: () => 't' },
  });
  await source.ask('备份策略', { extraPrompt: '只用两条要点', memoryContext: '长期回忆条目' });
  const first = chat.chat.mock.calls[0] as unknown as [{ messages: Array<{ content: string }> }];
  expect(first[0].messages[0]!.content).toContain('本次提示词要求：\n只用两条要点');
  expect(first[0].messages[0]!.content).toContain('长期回忆（供参考）：\n长期回忆条目');

  const stream = vi.fn(async function* () {
    yield '流式回答 [1]';
  });
  const streamChat = {
    chat: vi.fn(async () => ({ content: 'x' })),
    stream,
  };
  const streamSource = createBuiltinCitationSource({
    retrieval,
    chat: streamChat,
    clock: { now: () => 't' },
  });
  const deltas: string[] = [];
  await streamSource.streamAsk!('备份策略', {
    extraPrompt: '流式提示',
    memoryContext: '流式回忆',
    onDelta: (text) => deltas.push(text),
  });
  const second = stream.mock.calls[0] as unknown as [{ messages: Array<{ content: string }> }];
  expect(second[0].messages[0]!.content).toContain('流式提示');
  expect(second[0].messages[0]!.content).toContain('流式回忆');
  expect(deltas.join('')).toContain('流式回答');
});

test('内置引用源：streamEvents 的思考帧只回调 onReasoning，不进入答案', async () => {
  const d = await setup();
  const retrieval = makeService(d);
  const streamChat = {
    chat: vi.fn(async () => ({ content: 'x' })),
    stream: vi.fn(async function* () {
      yield '不应使用';
    }),
    streamEvents: vi.fn(async function* () {
      yield { type: 'reasoning' as const, text: '先检索' };
      yield { type: 'reasoning' as const, text: '' };
      yield { type: 'content' as const, text: '流式回答 [1]' };
      yield { type: 'content' as const, text: '' };
    }),
  };
  const source = createBuiltinCitationSource({
    retrieval,
    chat: streamChat,
    clock: { now: () => 't' },
  });
  const deltas: string[] = [];
  const reasoning: string[] = [];
  const answer = await source.streamAsk!('备份策略', {
    onDelta: (text) => deltas.push(text),
    onReasoning: (text) => reasoning.push(text),
  });
  expect(reasoning).toEqual(['先检索']);
  expect(deltas).toEqual(['流式回答 [1]']);
  expect(answer.answer).toBe('流式回答 [1]');
});
