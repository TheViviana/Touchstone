import { DEFAULT_CHAT_PREFERENCES } from './chat-preferences';
import { createModelAwareCitationSource } from './model-chat';
import { expect, test, vi } from 'vitest';

function ragFake() {
  const citations = [{ doc: 'a.md', chunk_id: 'c1', text: '原文', section: '一' }];
  return {
    ask: vi.fn(async () => ({ answer: '桥回答', citations })),
    streamAsk: vi.fn(async () => ({ answer: '桥流式', citations })),
    feedback: vi.fn(async () => undefined),
    search: vi.fn(
      async (): Promise<
        Array<{
          doc: string;
          chunk_id: string;
          text: string;
          section?: string;
          score?: number;
          rr_score?: number;
        }>
      > => [
        { doc: 'a.md', chunk_id: 'c1', text: '原文一', section: '一', rr_score: 0.9 },
        { doc: 'b.md', chunk_id: 'c2', text: '原文二', rr_score: 0.8 },
      ],
    ),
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
  ).toThrow(/retrieval capability/);
  const source = createModelAwareCitationSource({
    rag: { ask: vi.fn(), feedback: vi.fn() },
    retrieval: { search: vi.fn(async () => []) },
    model: { chat: vi.fn(), async *stream() {} },
    prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES }),
  });
  expect(source.streamAsk).toBeUndefined();
});

test('相似度阈值过滤低分命中，对话历史轮数与拒答文案可配置', async () => {
  const rag = ragFake();
  rag.search.mockResolvedValueOnce([
    { doc: 'high.md', chunk_id: 'c1', text: '高分片段', score: 0.9 },
    { doc: 'low.md', chunk_id: 'c2', text: '低分片段', score: 0.1 },
  ]);
  const chat = vi.fn<
    (options: {
      messages: Array<{ role: string; content: string }>;
    }) => Promise<{ content: string }>
  >(async () => ({ content: '只引用 [1]' }));
  const model = { chat, async *stream() {} };
  const history = [
    { role: 'user' as const, content: '第一轮' },
    { role: 'assistant' as const, content: '答一' },
    { role: 'user' as const, content: '第二轮' },
  ];
  const source = createModelAwareCitationSource({
    rag,
    model,
    prefs: () => ({
      ...DEFAULT_CHAT_PREFERENCES,
      similarityThreshold: 0.5,
      historyTurns: 2,
      refusalResponse: '资料不足，无法回答。',
    }),
  });

  const direct = await source.ask('问题', { model: 'm', history });
  expect(direct.citations.map((item) => item.doc)).toEqual(['high.md']);
  const messages = chat.mock.calls[0]?.[0].messages ?? [];
  expect(messages.filter((item) => item.role !== 'system').map((item) => item.content)).toEqual([
    '答一',
    '第二轮',
    '问题',
  ]);

  rag.search.mockResolvedValueOnce([{ doc: 'low.md', chunk_id: 'c2', text: '低分', score: 0.1 }]);
  const refused = await source.ask('无资料', { model: 'm' });
  expect(refused.answer).toBe('资料不足，无法回答。');
  expect(refused.citations).toEqual([]);
});

test('Chat 模式、上下文预算与历史字符上限会进入发送给模型的消息', async () => {
  const search = vi.fn(async () => [
    { doc: 'd.md', chunk_id: 'c1', text: '甲'.repeat(2000), score: 0.9 },
    { doc: 'd.md', chunk_id: 'c2', text: '乙'.repeat(2000), score: 0.8 },
  ]);
  const chat = vi.fn(async (options: { messages: Array<{ role: string; content: string }> }) => ({
    content: options.messages.length > 0 ? '回答 [1]' : '',
  }));
  const source = createModelAwareCitationSource({
    rag: { ask: vi.fn() } as never,
    model: { chat, stream: vi.fn() as never },
    prefs: () => ({
      ...DEFAULT_CHAT_PREFERENCES,
      chatMode: 'chat',
      maxContextChars: 600,
      historyTurns: 2,
      historyCharLimit: 120,
    }),
    retrieval: { search },
  });
  await source.ask('问题', {
    model: 'm1',
    history: [
      { role: 'user', content: '过'.repeat(200) },
      { role: 'assistant', content: '短回答' },
    ],
  });
  const messages = chat.mock.calls[0]?.[0]?.messages ?? [];
  expect(messages[0]?.content).toContain('资料不足时可以说明局限');
  expect(messages[0]?.content).not.toContain('乙'.repeat(10));
  expect(messages[1]?.content).toHaveLength(120);
});

test('直连与桥接都透传本次提示词与长期回忆', async () => {
  const rag = ragFake();
  const chat = vi.fn(async () => ({ content: '直连回答 [1]' }));
  const stream = vi.fn(async function* () {
    yield '流式直连 [1]';
  });
  const source = createModelAwareCitationSource({
    rag,
    model: { chat, stream },
    prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES, systemPrompt: '系统提示' }),
  });

  await source.ask('问题', {
    extraPrompt: '先给要点',
    memoryContext: '我的长期偏好',
  });
  expect(rag.ask).toHaveBeenCalledWith('问题', {
    extraPrompt: '先给要点',
    memoryContext: '我的长期偏好',
  });

  await source.ask('直连问题', {
    model: 'm1',
    extraPrompt: '先给要点',
    memoryContext: '我的长期偏好',
  });
  const messages = (
    chat.mock.calls[0] as unknown as [{ messages: Array<{ role: string; content: string }> }]
  )[0].messages;
  expect(messages[0]!.content).toContain('系统提示');
  expect(messages[0]!.content).toContain('本次提示词要求：\n先给要点');
  expect(messages[0]!.content).toContain('长期回忆（供参考）：\n我的长期偏好');

  await source.streamAsk!('流式问题', {
    model: 'm1',
    extraPrompt: '流式提示',
    memoryContext: '流式记忆',
    onDelta: vi.fn(),
  });
  const streamMessages = (
    stream.mock.calls[0] as unknown as [{ messages: Array<{ role: string; content: string }> }]
  )[0].messages;
  expect(streamMessages[0]!.content).toContain('流式提示');
  expect(streamMessages[0]!.content).toContain('流式记忆');
});

test('直连流式使用 streamEvents 时思考帧单独回调，不拼进答案与引用', async () => {
  const rag = ragFake();
  const model = {
    chat: vi.fn(async () => ({ content: 'unused' })),
    async *stream() {
      yield '不应使用';
    },
    async *streamEvents() {
      yield { type: 'reasoning' as const, text: '先查资料' };
      yield { type: 'reasoning' as const, text: '' };
      yield { type: 'content' as const, text: '答案 [1]' };
      yield { type: 'content' as const, text: '' };
    },
  };
  const source = createModelAwareCitationSource({
    rag,
    model,
    prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES }),
  });
  const onDelta = vi.fn();
  const onReasoning = vi.fn();
  const answer = await source.streamAsk!('问题', { model: 'm1', onDelta, onReasoning });
  expect(onReasoning.mock.calls.map((call) => call[0])).toEqual(['先查资料']);
  expect(onDelta.mock.calls.map((call) => call[0])).toEqual(['答案 [1]']);
  expect(answer.answer).toBe('答案 [1]');
  expect(answer.citations.map((item) => item.doc)).toEqual(['a.md']);
});

test('直连模型：allowGeneral 允许空命中直达模型并用通用提示词，默认仍拒答', async () => {
  const rag = ragFake();
  rag.search.mockResolvedValue([]);
  const chat = vi.fn(async () => ({ content: '通用回答' }));
  const model = {
    chat,
    async *stream() {
      yield '流式通用';
    },
  };
  const source = createModelAwareCitationSource({
    rag,
    model,
    prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES }),
  });

  const refusal = await source.ask('无资料', { model: 'm1' });
  expect(refusal.answer).toBe(DEFAULT_CHAT_PREFERENCES.refusalResponse);
  expect(chat).not.toHaveBeenCalled();

  const general = await source.ask('头脑风暴', {
    model: 'm1',
    allowGeneral: true,
    extraPrompt: '技能「头脑风暴」：正文',
    memoryContext: '长期回忆',
  });
  expect(general.answer).toBe('通用回答');
  expect(general.citations).toEqual([]);
  expect(chat).toHaveBeenCalledTimes(1);
  const messages = (
    chat.mock.calls[0] as unknown as [{ messages: Array<{ role: string; content: string }> }]
  )[0].messages;
  const system = messages[0]!.content;
  expect(system).toContain('按你的知识给出通用回答');
  expect(system).toContain('技能「头脑风暴」：正文');
  expect(system).toContain('长期回忆');
  expect(system).not.toContain('参考资料：');

  const onDelta = vi.fn();
  const streamed = await source.streamAsk!('再想一个', {
    model: 'm1',
    allowGeneral: true,
    onDelta,
  });
  expect(streamed.answer).toBe('流式通用');
  expect(streamed.citations).toEqual([]);
  expect(onDelta).toHaveBeenCalledWith('流式通用');
});

test('英文界面下默认拒答文案随 locale，自定义拒答保持用户设置', async () => {
  const englishRefusal = 'The reference material does not contain a clear basis for this question.';
  const rag = ragFake();
  rag.search.mockResolvedValue([]);
  const model = { chat: vi.fn(async () => ({ content: 'unused' })), async *stream() {} };
  const source = createModelAwareCitationSource({
    rag,
    model,
    prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES }),
  });
  expect((await source.ask('无资料', { model: 'm1', locale: 'en' })).answer).toBe(englishRefusal);
  expect(
    (await source.streamAsk!('无资料', { model: 'm1', locale: 'en', onDelta: vi.fn() })).answer,
  ).toBe(englishRefusal);

  const custom = createModelAwareCitationSource({
    rag,
    model,
    prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES, refusalResponse: '自定义拒答' }),
  });
  expect((await custom.ask('无资料', { model: 'm1', locale: 'en' })).answer).toBe('自定义拒答');
});
