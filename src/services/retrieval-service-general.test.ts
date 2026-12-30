import { expect, test, vi } from 'vitest';
import { createMemoryVectorIndex, createKernelKeywordIndex } from '@adapters';
import { chunkDocument } from '@kernel';
import type { RagChunk, RagManifestDoc } from '@kernel';
import type { EmbeddingPort, RetrievalSettings } from '@ports';
import { createBuiltinCitationSource, createRetrievalService } from './retrieval-service';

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

function chatFake(answer = '每周备份 [1]，详见 [2]。') {
  const chat = vi.fn(async () => ({ content: answer }));
  const stream = vi.fn(async function* () {
    yield '每周备份';
    yield ' [1]';
  });
  return { chat, stream, port: { chat, stream } };
}

test('内置引用源：allowGeneral 无命中直达模型并用通用提示词，默认拒答与有命中路径不变', async () => {
  const d = await setup();
  d.settings.value = { ...d.settings.value, rankMode: 'rrf' };
  const retrieval = makeService(d);
  const chat = chatFake();
  const source = createBuiltinCitationSource({
    retrieval,
    chat: chat.port,
    systemPrompt: () => '严格资料提示词',
    generalSystemPrompt: () => '通用对话提示词',
    clock: { now: () => 't' },
  });

  // 有命中 + allowGeneral：仍带参考资料并回传引用，只把基础系统提示词换成通用版。
  const grounded = await source.ask('备份策略', { allowGeneral: true });
  expect(grounded.answer).toContain('[1]');
  expect(grounded.citations.length).toBeGreaterThan(0);
  const groundedCall = chat.chat.mock.calls[0] as unknown as [
    { messages: Array<{ role: string; content: string }> },
  ];
  const groundedSystem = groundedCall[0].messages[0]!.content;
  expect(groundedSystem).toContain('通用对话提示词');
  expect(groundedSystem).not.toContain('严格资料提示词');
  expect(groundedSystem).toContain('参考资料：');
  expect(groundedSystem).toContain('[1] 文档：备份策略.md');

  // 无命中（检索引擎关闭）：默认仍拒答且不调模型。
  const off = createRetrievalService({
    embedding: d.embedding,
    vectorIndex: d.vectorIndex,
    keyword: d.keyword,
    settings: () => d.settings.value,
    engine: () => 'off',
  });
  const offChat = chatFake('通用回答');
  const offSource = createBuiltinCitationSource({
    retrieval: off,
    chat: offChat.port,
    systemPrompt: () => '严格资料提示词',
    generalSystemPrompt: () => '通用对话提示词',
  });
  const refusal = await offSource.ask('帮我构思一个新想法');
  expect(refusal.citations).toEqual([]);
  expect(refusal.answer).toContain('检索引擎已关闭');
  expect(offChat.chat).not.toHaveBeenCalled();

  const general = await offSource.ask('帮我构思一个新想法', { allowGeneral: true });
  expect(general.answer).toBe('通用回答');
  expect(general.citations).toEqual([]);
  expect(offChat.chat).toHaveBeenCalledTimes(1);
  const generalSystem = (
    offChat.chat.mock.calls[0] as unknown as [{ messages: Array<{ content: string }> }]
  )[0].messages[0]!.content;
  expect(generalSystem).toContain('通用对话提示词');
  expect(generalSystem).not.toContain('严格资料提示词');
  expect(generalSystem).not.toContain('参考资料：');

  // 流式路径同样透传 allowGeneral；未配置通用提示词时回退严格提示词。
  const onDelta = vi.fn();
  const fallback = createBuiltinCitationSource({
    retrieval: off,
    chat: offChat.port,
    systemPrompt: () => '严格资料提示词',
  });
  const streamed = await fallback.streamAsk!('继续', { allowGeneral: true, onDelta });
  expect(streamed.answer).toContain('每周备份');
  expect(onDelta).toHaveBeenCalled();
  expect(offChat.stream).toHaveBeenCalledTimes(1);
  const streamCall = offChat.stream.mock.calls[0] as unknown as [
    { messages: Array<{ content: string }> },
  ];
  expect(streamCall[0].messages[0]!.content).toContain('严格资料提示词');
  expect(streamCall[0].messages[0]!.content).not.toContain('参考资料：');
});
