import type { Note } from '@kernel';
import { describe, expect, test, vi } from 'vitest';
import { createAskService } from './ask-service';
import { createDraftWriter, createToolLoop } from './tool-loop';
import type { AgentToolExecutors } from './tool-loop';
import type { AgentToolEvent, ImportStore, ToolCall, ToolChatRequest } from '@ports';

function toolCall(id: string, name: string, args: unknown): ToolCall {
  return {
    id,
    type: 'function',
    function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) },
  };
}

function executors(overrides: Partial<AgentToolExecutors> = {}): AgentToolExecutors {
  return {
    search: vi.fn(async () => [
      { doc: '世界人权宣言', chunkId: 'c1', text: '人人生而自由。', noteId: 'n1', section: '序言' },
      { doc: '历史文档', chunkId: 'c2', text: '历史摘录' },
    ]),
    readPassage: vi.fn(async (noteId) =>
      noteId === 'n1'
        ? { title: '世界人权宣言', text: '人人生而自由。', offset: 0, total: 7 }
        : null,
    ),
    listPublished: vi.fn(async () => [
      { title: '世界人权宣言', noteId: 'n1', publishedAt: '2026-01-01' },
    ]),
    ...overrides,
  };
}

describe('受控工具循环', () => {
  test('检索→读取→清单→最终回答：回填 tool 消息、收集引用并通知事件', async () => {
    const requests: ToolChatRequest[] = [];
    const responses = [
      {
        content: '',
        reasoning: '先检索',
        toolCalls: [
          toolCall('call-1', 'search_notes', { query: '自由', topK: 2 }),
          toolCall('call-2', 'read_passage', { noteId: 'n1', offset: 0, length: 50 }),
          toolCall('call-3', 'list_published', {}),
        ],
      },
      { content: '根据检索结果，人人生而自由 [1]。', reasoning: '整理答案' },
    ];
    const loop = createToolLoop({
      chat: {
        chat: async (request) => {
          requests.push(request);
          return responses.shift()!;
        },
      },
      executors: executors(),
    });
    const events: AgentToolEvent[] = [];
    const deltas: string[] = [];
    const reasonings: string[] = [];
    const result = await loop.run({
      question: '人人生而自由吗？',
      history: [{ role: 'user', content: '上文' }],
      extraPrompt: '用中文',
      memoryContext: '长期回忆',
      model: 'm1',
      signal: new AbortController().signal,
      handlers: {
        onDelta: (text) => deltas.push(text),
        onReasoning: (text) => reasonings.push(text),
        onToolEvent: (event) => events.push(event),
      },
    });
    expect(result.answer).toBe('根据检索结果，人人生而自由 [1]。');
    expect(result.rounds).toBe(2);
    expect(result.exceeded).toBe(false);
    expect(deltas).toEqual(['根据检索结果，人人生而自由 [1]。']);
    expect(reasonings).toEqual(['先检索', '整理答案']);
    expect(result.citations).toEqual([
      { doc: '世界人权宣言', chunk_id: 'c1', text: '人人生而自由。', section: '序言' },
      { doc: '历史文档', chunk_id: 'c2', text: '历史摘录' },
    ]);
    expect(requests).toHaveLength(2);
    expect(requests[0]?.model).toBe('m1');
    expect(requests[0]?.messages[0]?.content).toContain('长期回忆');
    expect(requests[0]?.messages[0]?.content).toContain('用中文');
    expect(requests[0]?.messages[1]).toEqual({ role: 'user', content: '上文' });
    const second = requests[1]?.messages ?? [];
    expect(second.at(-1)).toMatchObject({
      role: 'tool',
      toolCallId: 'call-3',
      name: 'list_published',
    });
    expect(JSON.parse(second.at(-1)!.content)).toMatchObject({ ok: true });
    expect(events.map((event) => `${event.name}:${event.status}`)).toEqual([
      'search_notes:running',
      'search_notes:done',
      'read_passage:running',
      'read_passage:done',
      'list_published:running',
      'list_published:done',
    ]);
    expect(events[1]?.result).toContain('检索命中 2 条');
    expect(events[3]?.result).toContain('读取《世界人权宣言》');
    expect(events[5]?.result).toBe('已发布文档 1 篇');
    expect(events[1]?.argsSummary).toBe('query=自由 topK=2');
  });

  test('未知工具、非法参数、读取不存在与执行器异常都回填错误且不中断循环', async () => {
    const requests: ToolChatRequest[] = [];
    const loop = createToolLoop({
      chat: {
        chat: async (request) => {
          requests.push(request);
          if (requests.length === 1) {
            return {
              content: '',
              toolCalls: [
                toolCall('b1', 'delete_all', {}),
                toolCall('b2', 'search_notes', '{"query":""}'),
                toolCall('b3', 'read_passage', { noteId: 'missing' }),
                toolCall('b4', 'search_notes', { query: '报错' }),
                toolCall('b5', 'search_notes', { query: '空' }),
              ],
            };
          }
          return { content: '', toolCalls: [] };
        },
      },
      executors: executors({
        search: vi.fn(async (query) => {
          if (query === '报错') throw new Error('检索不可用');
          return [];
        }),
      }),
    });
    const events: AgentToolEvent[] = [];
    const result = await loop.run({
      question: '测试错误',
      handlers: { onToolEvent: (e) => events.push(e) },
    });
    expect(result.answer).toBe('模型没有返回回答内容，请重试。');
    expect(events.filter((event) => event.status === 'error')).toHaveLength(4);
    expect(events.find((e) => e.id === 'b1')?.error).toContain('不在白名单');
    expect(events.find((e) => e.id === 'b2')?.error).toContain('参数不合法');
    expect(events.filter((e) => e.id === 'b3').at(-1)?.error).toContain('未找到笔记');
    expect(events.filter((e) => e.id === 'b4').at(-1)?.error).toBe('检索不可用');
    const lastDone = events.filter((e) => e.id === 'b5').at(-1);
    expect(lastDone?.status).toBe('done');
    expect(lastDone?.result).toBe('检索命中 0 条');
    const toolMessages = requests[1]?.messages.filter((message) => message.role === 'tool') ?? [];
    expect(toolMessages).toHaveLength(5);
    expect(JSON.parse(toolMessages[0]!.content)).toMatchObject({ ok: false });
  });

  test('单轮工具调用超过上限时拒绝多余调用', async () => {
    const calls = Array.from({ length: 7 }, (_, index) =>
      toolCall(`c${index}`, 'list_published', {}),
    );
    const loop = createToolLoop({
      chat: {
        chat: async (request) =>
          request.messages.some((message) => message.role === 'tool')
            ? { content: '完成' }
            : { content: '', toolCalls: calls },
      },
      executors: executors(),
    });
    const events: AgentToolEvent[] = [];
    const result = await loop.run({
      question: '多调用',
      handlers: { onToolEvent: (e) => events.push(e) },
    });
    expect(result.answer).toBe('完成');
    expect(events.filter((event) => event.status === 'done')).toHaveLength(6);
    expect(events.at(-1)?.status).toBe('error');
    expect(events.at(-1)?.error).toContain('超过单轮工具调用上限');
  });

  test('达到最大轮次时强制收束，不再继续调用工具', async () => {
    let calls = 0;
    const loop = createToolLoop({
      chat: {
        chat: async () => {
          calls += 1;
          return {
            content: calls === 3 ? '最后一轮回答' : '',
            toolCalls: [toolCall(`r${calls}`, 'list_published', {})],
          };
        },
      },
      executors: executors(),
    });
    const result = await loop.run({ question: '循环' });
    expect(calls).toBe(3);
    expect(result.rounds).toBe(3);
    expect(result.exceeded).toBe(true);
    expect(result.answer).toBe('最后一轮回答');

    const empty = createToolLoop({
      chat: {
        chat: async () => ({ content: '', toolCalls: [toolCall('x', 'list_published', {})] }),
      },
      executors: executors(),
    });
    const exceeded = await empty.run({ question: '空最终话' });
    expect(exceeded.exceeded).toBe(true);
    expect(exceeded.answer).toContain('已达到最大工具调用轮次');
  });

  test('propose_note 只进入待确认，不自动写草稿；onToolEvent 更新同一事件', async () => {
    const loop = createToolLoop({
      chat: {
        chat: async (request) => {
          if (request.messages.some((message) => message.role === 'tool')) {
            return { content: '已提出草稿，请确认。' };
          }
          return {
            content: '',
            toolCalls: [
              toolCall('p1', 'propose_note', { title: '新草稿', markdown: '# 内容' }),
              toolCall('p2', 'list_published', {}),
            ],
          };
        },
      },
      executors: executors(),
    });
    const seen: AgentToolEvent[] = [];
    const result = await loop.run({
      question: '写草稿',
      handlers: { onToolEvent: (event) => seen.push({ ...event }) },
    });
    expect(result.answer).toBe('已提出草稿，请确认。');
    const awaiting = result.events.find((event) => event.id === 'p1');
    expect(awaiting?.status).toBe('awaiting-confirm');
    expect(awaiting?.draft).toEqual({ callId: 'p1', title: '新草稿', markdown: '# 内容' });
    expect(awaiting?.argsSummary).toBe('标题=新草稿，正文 4 字');
    expect(result.events.filter((event) => event.id === 'p1')).toHaveLength(1);
    expect(seen.filter((event) => event.id === 'p1').at(-1)?.status).toBe('awaiting-confirm');
  });

  test('locale=en 时工具摘要与等待确认提示为英文，未返回回答提示也跟随语言', async () => {
    const loop = createToolLoop({
      chat: {
        chat: async (request) => {
          if (request.messages.some((message) => message.role === 'tool')) {
            return { content: 'Done' };
          }
          return {
            content: '',
            toolCalls: [
              toolCall('e1', 'search_notes', { query: '自由' }),
              toolCall('e2', 'read_passage', { noteId: 'n1' }),
              toolCall('e3', 'read_passage', { noteId: 'missing' }),
              toolCall('e4', 'list_published', {}),
              toolCall('e5', 'propose_note', { title: 'Draft', markdown: '# Body' }),
            ],
          };
        },
      },
      executors: executors(),
    });
    const events: AgentToolEvent[] = [];
    const result = await loop.run({
      question: 'q',
      locale: 'en',
      handlers: { onToolEvent: (event) => events.push({ ...event }) },
    });
    const latest = (id: string) => events.filter((event) => event.id === id).at(-1);
    expect(result.answer).toBe('Done');
    expect(latest('e1')?.result).toBe('2 search hits: 世界人权宣言, 历史文档');
    expect(latest('e2')?.result).toBe('Read "世界人权宣言" (7 of 7 characters)');
    expect(latest('e3')?.error).toBe('Note not found: missing');
    expect(latest('e4')?.result).toBe('1 published document');
    expect(latest('e5')?.result).toContain('Awaiting user confirmation');

    const empty = createToolLoop({
      chat: { chat: async () => ({ content: '' }) },
      executors: executors(),
    });
    const emptyResult = await empty.run({ question: 'q', locale: 'en' });
    expect(emptyResult.answer).toBe('The model returned no answer. Please try again.');
  });
});

describe('草稿写入器：只写 staging/', () => {
  const clock = { now: () => '2026-12-26T00:00:00.000Z' };
  const ids = { next: (prefix: string) => `${prefix}-1` };

  test('REG-024 草稿只进 staging：合法草稿写入暂存，非法参数直接拒绝', async () => {
    const writeStaging = vi.fn(async (note: Note) => {
      void note;
      return { hash: 'h1' };
    });
    const writer = createDraftWriter({
      store: { writeStaging } as unknown as Pick<ImportStore, 'writeStaging'>,
      clock,
      ids,
    });
    const ok = await writer({ callId: 'p1', title: '草稿标题', markdown: '# 正文' });
    expect(ok).toEqual({ ok: true, noteId: 'draft-1', title: '草稿标题' });
    expect(writeStaging).toHaveBeenCalledTimes(1);
    const note = writeStaging.mock.calls[0]![0];
    expect(note).toMatchObject({
      id: 'draft-1',
      title: '草稿标题',
      status: 'draft',
      verdict: 'open',
      body: '# 正文',
      source: { kind: 'markdown', path: 'staging/draft-1.md' },
      cleaning: { mode: 'fidelity', report: null, coverage: null },
    });

    const invalid = await writer({ callId: 'p2', title: '   ', markdown: '# 正文' });
    expect(invalid.ok).toBe(false);
    expect(writeStaging).toHaveBeenCalledTimes(1);
  });

  test('写盘失败返回错误而不是抛出', async () => {
    const writer = createDraftWriter({
      store: {
        writeStaging: async () => {
          throw new Error('磁盘已满');
        },
      },
      clock,
      ids,
    });
    const result = await writer({ callId: 'p1', title: '标题', markdown: '正文' });
    expect(result).toEqual({ ok: false, error: '磁盘已满' });
  });
});

describe('AskService 与受控工具循环的开关接线', () => {
  function deps(overrides: Record<string, unknown> = {}) {
    const rag = {
      ask: vi.fn(async () => ({ answer: '普通回答', citations: [] })),
      feedback: vi.fn(async () => undefined),
    };
    return { rag, ...overrides };
  }

  test('allowGeneral 时系统提示词切为通用口径；默认仍要求基于工具结果', async () => {
    const requests: ToolChatRequest[] = [];
    const loop = createToolLoop({
      chat: {
        chat: async (request) => {
          requests.push(request);
          return { content: '回答' };
        },
      },
      executors: executors(),
    });
    await loop.run({ question: '普通问题' });
    expect(requests[0]!.messages[0]!.content).toContain('回答必须基于工具返回的知识库内容');

    await loop.run({ question: '头脑风暴', allowGeneral: true, extraPrompt: '技能正文' });
    const generalPrompt = requests[1]!.messages[0]!.content;
    expect(generalPrompt).toContain('可按你的知识给出通用回答');
    expect(generalPrompt).toContain('技能正文');
    expect(generalPrompt).not.toContain('回答必须基于工具返回的知识库内容');
  });

  test('关闭时走原有问答；打开时走工具循环并透传事件、引用与确认方法', async () => {
    const base = deps();
    let enabled = false;
    const loop = createToolLoop({
      chat: {
        chat: async (request) =>
          request.messages.some((message) => message.role === 'tool')
            ? { content: '工具回答 [1]' }
            : { content: '', toolCalls: [toolCall('s1', 'search_notes', { query: '自由' })] },
      },
      executors: executors(),
    });
    const confirmDraft = vi.fn(async () => ({ ok: true, noteId: 'draft-1', title: '草稿' }));
    const ask = createAskService({
      rag: base.rag,
      locator: {
        locate: async (title) =>
          title === '世界人权宣言' ? { noteId: 'n1', contentHash: null } : null,
      },
      notes: {
        read: async () => ({
          id: 'n1',
          title: '世界人权宣言',
          status: 'draft',
          verdict: 'open',
          tags: [],
          source: { kind: 'markdown', path: 'p', sha256: 's', importedAt: 't' },
          cleaning: { mode: 'fidelity', report: null, coverage: null },
          rag: {
            docId: null,
            publishedTitle: null,
            publishedAt: null,
            contentHash: null,
            workspace: 'rag2',
          },
          createdAt: 't',
          updatedAt: 't',
          body: '人人生而自由。',
        }),
      },
      agentTools: () => enabled,
      toolLoop: loop,
      confirmDraft,
      promptContext: () => ({ userName: '零', workspace: '/w', noteTitle: '标题' }),
    });
    expect(ask.agentToolsEnabled?.()).toBe(false);
    await ask.ask('问题');
    expect(base.rag.ask).toHaveBeenCalledTimes(1);

    enabled = true;
    expect(ask.agentToolsEnabled?.()).toBe(true);
    const events: AgentToolEvent[] = [];
    const answer = await ask.stream('自由是什么？', {
      history: [{ role: 'user', content: '前文' }],
      model: 'm',
      extraPrompt: '变量 {{userName}}',
      memoryContext: '回忆',
      signal: new AbortController().signal,
      onDelta: () => undefined,
      onReasoning: () => undefined,
      onToolEvent: (event) => events.push(event),
    });
    expect(answer.answer).toBe('工具回答 [1]');
    expect(answer.citations).toHaveLength(2);
    expect(answer.citations[0]).toMatchObject({ doc: '世界人权宣言', noteId: 'n1' });
    expect(answer.citations[1]).toMatchObject({ doc: '历史文档', noteId: null });
    expect(events.some((event) => event.name === 'search_notes')).toBe(true);
    expect(base.rag.ask).toHaveBeenCalledTimes(1);
    expect(ask.confirmDraft).toBe(confirmDraft);

    const nonStream = await ask.ask('再问', {
      history: [{ role: 'user', content: '前文' }],
      model: 'm',
      extraPrompt: '变量 {{noteTitle}}',
      memoryContext: '回忆',
    });
    expect(nonStream.answer).toBe('工具回答 [1]');
  });
});
