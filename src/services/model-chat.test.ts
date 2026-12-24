import { DEFAULT_CHAT_PREFERENCES } from './chat-preferences';
import { createModelAwareCitationSource } from './model-chat';
import { expect, test, vi } from 'vitest';

function ragFake() {
  const citations = [{ doc: 'a.md', chunk_id: 'c1', text: '原文', section: '一' }];
  return {
    ask: vi.fn(async () => ({ answer: '桥回答', citations })),
    streamAsk: vi.fn(async () => ({ answer: '桥流式', citations })),
    feedback: vi.fn(async () => undefined),
    search: vi.fn(async () => [
      { doc: 'a.md', chunk_id: 'c1', text: '原文一', section: '一', rr_score: 0.9 },
      { doc: 'b.md', chunk_id: 'c2', text: '原文二', rr_score: 0.8 },
    ]),
  };
}

test('未选择模型时桥接原 RAG2 路径；选择模型后检索直连并只保留被引用命中', async () => {
  const rag = ragFake();
  const model = {
    chat: vi.fn(async () => ({ content: '答案引用 [2]' })),
    async *stream() {},
  };
  const source = createModelAwareCitationSource({
    rag,
    model,
    prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES, systemPrompt: '自定义提示', topK: 5 }),
  });

  const bridge = await source.ask('问题');
  expect(bridge.answer).toBe('桥回答');
  expect(rag.search).not.toHaveBeenCalled();

  const direct = await source.ask('问题', {
    model: 'deepseek-chat',
    history: [{ role: 'user', content: '旧问题' }],
  });
  expect(rag.search).toHaveBeenCalledWith('问题', { topK: 5, expand: true });
  expect(model.chat).toHaveBeenCalledWith(
    expect.objectContaining({ model: 'deepseek-chat', maxTokens: 1024 }),
  );
  expect(direct.trace_id).toBe('model:deepseek-chat');
  expect(direct.citations.map((item) => item.doc)).toEqual(['b.md']);
});

test('流式直连拼接增量、过滤空块，检索为空时返回明确未命中', async () => {
  const rag = ragFake();
  const model = {
    chat: vi.fn(async () => ({ content: 'unused' })),
    async *stream() {
      yield '第一段';
      yield '';
      yield '第二段 [1]';
    },
  };
  const source = createModelAwareCitationSource({
    rag,
    model,
    prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES }),
  });
  const onDelta = vi.fn();
  const answer = await source.streamAsk!('问题', { model: 'm1', onDelta });
  expect(onDelta.mock.calls.map((call) => call[0])).toEqual(['第一段', '第二段 [1]']);
  expect(answer.answer).toBe('第一段第二段 [1]');
  expect(answer.citations.map((item) => item.doc)).toEqual(['a.md']);

  rag.search.mockResolvedValueOnce([]);
  const empty = await source.streamAsk!('无资料', { model: 'm1', onDelta });
  expect(empty.citations).toEqual([]);
  expect(empty.answer).toContain('资料中未提及');
});

test('RAG 未提供检索能力时构造报错；无流式能力时不暴露 streamAsk', () => {
  expect(() =>
    createModelAwareCitationSource({
      rag: { ask: vi.fn(), feedback: vi.fn() },
      model: { chat: vi.fn(), async *stream() {} },
      prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES }),
    }),
  ).toThrow(/检索能力/);
  const source = createModelAwareCitationSource({
    rag: { ask: vi.fn(), feedback: vi.fn() },
    retrieval: { search: vi.fn(async () => []) },
    model: { chat: vi.fn(), async *stream() {} },
    prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES }),
  });
  expect(source.streamAsk).toBeUndefined();
});
