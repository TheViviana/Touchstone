import type { Note } from '@kernel';
import { contentHashOf } from '@kernel';
import type {
  CitationDocument,
  CitationLocator,
  CitationNoteReader,
  CitationSource,
  PublishRecord,
} from '@ports';
import type { AgentToolLoop } from './tool-loop';
import { expect, test, vi } from 'vitest';
import {
  askWithCitations,
  createAskService,
  createNoteCitationLocator,
  markHistoricalDocument,
} from './ask-service';

const clock = { now: () => '2026-12-23T08:00:00.000Z' };
const TITLE = '砚/备份/备份策略.md';

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-a',
    title: '备份策略',
    status: 'published',
    verdict: 'supported',
    tags: ['备份'],
    source: { kind: 'manual', path: '', sha256: '', importedAt: clock.now() },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: 'kb-abc',
      publishedTitle: TITLE,
      publishedAt: clock.now(),
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '这是原始正文。',
    ...overrides,
  };
}

function rag(citations: CitationDocument[], extra: { trace_id?: string } = {}): CitationSource {
  return {
    ask: async () => ({ answer: '每周做一次全量备份。', citations, ...extra }),
    feedback: async () => {},
  };
}

function locatorOf(target: { noteId: string; contentHash: string | null } | null): CitationLocator {
  return { locate: async () => target };
}

const notesOf = (value: Note): CitationNoteReader => ({ read: async () => value });

test('T1 片段在正文里定位失败时保留原文摘录与笔记，不静默吞掉', async () => {
  const message = await askWithCitations(
    {
      rag: rag([{ doc: TITLE, chunk_id: 'c1', text: '正文里没有的片段' }]),
      locator: locatorOf({ noteId: 'note-a', contentHash: await contentHashOf('这是原始正文。') }),
      notes: notesOf(note()),
      clock,
    },
    '备份怎么做',
  );

  expect(message.citations[0]).toMatchObject({
    noteId: 'note-a',
    historical: false,
    stale: false,
    snippet: null,
  });
  expect(message.citations[0]?.text).toBe('正文里没有的片段');
});

test('T2 笔记正文与发布哈希不同则标 stale', async () => {
  const message = await askWithCitations(
    {
      rag: rag([{ doc: TITLE, chunk_id: 'c1', text: '这是原始正文' }]),
      locator: locatorOf({ noteId: 'note-a', contentHash: await contentHashOf('这是原始正文。') }),
      notes: notesOf(note({ body: '改过的正文。' })),
      clock,
    },
    '备份怎么做',
  );

  expect(message.citations[0]).toMatchObject({ noteId: 'note-a', stale: true, historical: false });
});

test('正文未变时片段可定位且不标 stale', async () => {
  const body = '这是原始正文。';
  const message = await askWithCitations(
    {
      rag: rag([{ doc: TITLE, chunk_id: 'c1', text: '原始正文' }]),
      locator: locatorOf({ noteId: 'note-a', contentHash: await contentHashOf(body) }),
      notes: notesOf(note()),
      clock,
    },
    '备份怎么做',
  );

  expect(message.citations[0]?.snippet).toEqual({ start: 2, end: 6 });
  expect(message.citations[0]?.stale).toBe(false);
  expect(message.citations[0]?.noteTitle).toBe('备份策略');
});

test('T3 没有发布记录的文档标为历史文档，不伪造 noteId', async () => {
  const message = await askWithCitations(
    {
      rag: rag([{ doc: '历史文档/旧笔记.md' }]),
      locator: locatorOf(null),
      notes: notesOf(note()),
      clock,
    },
    '旧内容怎么说的',
  );

  expect(message.citations[0]).toMatchObject({
    historical: true,
    noteId: null,
    stale: false,
    snippet: null,
  });
});

test('笔记读不到时按历史文档处理，不让整条回答失败', async () => {
  const message = await askWithCitations(
    {
      rag: rag([{ doc: TITLE }]),
      locator: locatorOf({ noteId: 'note-a', contentHash: 'deadbeef' }),
      notes: {
        read: async () => {
          throw new Error('笔记已被删除');
        },
      },
      clock,
    },
    '备份怎么做',
  );

  expect(message.citations[0]?.historical).toBe(true);
  expect(message.citations[0]?.noteId).toBeNull();
});

test('桥没给的 rr_score / section / chunk_id / trace_id 一律保持 undefined', async () => {
  const message = await askWithCitations(
    {
      rag: rag([{ doc: '历史文档/旧笔记.md' }]),
      locator: locatorOf(null),
      notes: notesOf(note()),
      clock,
    },
    '旧内容怎么说的',
  );

  expect(message.citations[0]?.rrScore).toBeUndefined();
  expect(message.citations[0]?.section).toBeUndefined();
  expect(message.citations[0]?.chunkId).toBeUndefined();
  expect(message.traceId).toBeUndefined();
});

test('trace_id 与引用字段原样透传，提问时间取注入时钟', async () => {
  const message = await askWithCitations(
    {
      rag: rag(
        [{ doc: '历史文档/旧笔记.md', chunk_id: 'c9', section: '## 结论', rr_score: 0.82 }],
        {
          trace_id: 'trace-1',
        },
      ),
      locator: locatorOf(null),
      notes: notesOf(note()),
      clock,
    },
    '  备份怎么做  ',
  );

  expect(message).toMatchObject({
    question: '备份怎么做',
    answer: '每周做一次全量备份。',
    traceId: 'trace-1',
    askedAt: '2026-12-23T08:00:00.000Z',
  });
  expect(message.citations[0]).toMatchObject({
    chunkId: 'c9',
    section: '## 结论',
    rrScore: 0.82,
  });
});

test('空问题直接拒绝且不请求桥', async () => {
  const ask = vi.fn(async () => ({ answer: '', citations: [] }));
  const source: CitationSource = { ask, feedback: async () => {} };

  await expect(
    askWithCitations(
      { rag: source, locator: locatorOf(null), notes: notesOf(note()), clock },
      '   ',
    ),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
  expect(ask).not.toHaveBeenCalled();
});

test('未注入时钟时用当前时间，不产出空值', async () => {
  const message = await askWithCitations(
    { rag: rag([]), locator: locatorOf(null), notes: notesOf(note()) },
    '备份怎么做',
  );

  expect(message.askedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect(message.citations).toEqual([]);
});

test('createAskService 的 feedback 把 trace_id 与投票转给桥', async () => {
  const feedback = vi.fn(async () => {});
  const service = createAskService({
    rag: { ask: async () => ({ answer: '回答', citations: [] }), feedback },
    locator: locatorOf(null),
    notes: notesOf(note()),
    clock,
  });

  await expect(service.ask('备份怎么做')).resolves.toMatchObject({ answer: '回答' });
  await service.feedback({ traceId: 'trace-1', vote: 'up' });
  expect(feedback).toHaveBeenCalledWith({ trace_id: 'trace-1', vote: 'up' });
});

test('markHistoricalDocument 清掉回跳目标并保留片段原文', () => {
  const marked = markHistoricalDocument({
    doc: '历史文档/旧笔记.md',
    chunkId: 'c1',
    text: '旧片段',
    noteId: 'note-a',
    noteTitle: '备份策略',
    historical: false,
    stale: true,
    snippet: { start: 0, end: 3 },
  });

  expect(marked).toMatchObject({
    historical: true,
    noteId: null,
    stale: false,
    snippet: null,
    text: '旧片段',
  });
});

/** 只实现问答用得到的 `list`/`read`，读不到抛错模拟笔记被删。 */
function repositoryOf(values: Note[]) {
  return {
    list: async () => values.map((item) => ({ id: item.id })),
    read: async (id: string) => {
      const found = values.find((item) => item.id === id);
      if (!found) throw new Error(`笔记不存在：${id}`);
      return found;
    },
  };
}

function recordOf(overrides: Partial<PublishRecord> = {}): PublishRecord {
  return {
    noteId: 'note-a',
    docId: 'kb-abc',
    docUuid: '5ad626d5-3f70-5f68-abea-795c98c51751',
    docPath: 'custom-documents/kb-abc.json',
    publishedTitle: TITLE,
    previousPublishedTitles: [],
    contentHash: 'hash-at-publish',
    publishedAt: '2026/12/23 09:00:00',
    status: 'published',
    previousDocPath: null,
    ...overrides,
  };
}

test('生产定位器按当前标题回跳，并用发布记录里的哈希判过期', async () => {
  const locator = createNoteCitationLocator({
    notes: repositoryOf([note()]),
    log: { read: async () => null, list: async () => [recordOf()] },
  });

  await expect(locator.locate(TITLE)).resolves.toEqual({
    noteId: 'note-a',
    contentHash: 'hash-at-publish',
  });
});

test('改名重发后，旧标题仍经 previousPublishedTitles 回跳到同一笔记（M3 验收第 6 条）', async () => {
  const locator = createNoteCitationLocator({
    notes: repositoryOf([
      note({ rag: { ...note().rag, publishedTitle: '砚/备份/备份策略-v2.md' } }),
    ]),
    log: {
      read: async () => null,
      list: async () => [
        recordOf({
          publishedTitle: '砚/备份/备份策略-v2.md',
          previousPublishedTitles: [TITLE],
        }),
      ],
    },
  });

  await expect(locator.locate(TITLE)).resolves.toEqual({
    noteId: 'note-a',
    contentHash: 'hash-at-publish',
  });
});

test('定位器对未知标题返回 null；记录在但笔记已删也返回 null，不伪造回跳', async () => {
  const unknown = createNoteCitationLocator({
    notes: repositoryOf([note({ rag: { ...note().rag, publishedTitle: '其他标题' } })]),
    log: { read: async () => null, list: async () => [recordOf()] },
  });
  await expect(unknown.locate('不存在的标题')).resolves.toBeNull();

  const removed = createNoteCitationLocator({
    notes: repositoryOf([]),
    log: { read: async () => null, list: async () => [recordOf()] },
  });
  await expect(removed.locate(TITLE)).resolves.toBeNull();
});

test('没有发布记录时退回笔记当前发布身份', async () => {
  const locator = createNoteCitationLocator({
    notes: repositoryOf([note()]),
    log: { read: async () => null, list: async () => [] },
  });

  await expect(locator.locate(TITLE)).resolves.toEqual({
    noteId: 'note-a',
    contentHash: null,
  });
});

test('历史同步文档按 rag.publishedTitle / 原标题回跳，不误判为历史文档', async () => {
  const synced = note({
    id: 'note-sync',
    title: '02-ProGit/04-服务器上的-Git.md',
    tags: [],
    rag: {
      ...note().rag,
      docId: 'kb-sync',
      publishedTitle: '02-ProGit/04-服务器上的-Git.md',
    },
  });
  const locator = createNoteCitationLocator({
    notes: repositoryOf([synced]),
    log: { read: async () => null, list: async () => [] },
  });

  await expect(locator.locate('02-ProGit/04-服务器上的-Git.md')).resolves.toEqual({
    noteId: 'note-sync',
    contentHash: null,
  });
  await expect(locator.locate('02-ProGit/04-服务器上的-Git')).resolves.toEqual({
    noteId: 'note-sync',
    contentHash: null,
  });
  await expect(
    locator.locateMany?.(['02-ProGit/04-服务器上的-Git.md', 'kb-sync', '缺失.md']),
  ).resolves.toEqual([
    { noteId: 'note-sync', contentHash: null },
    { noteId: 'note-sync', contentHash: null },
    null,
  ]);
});

test('stream 逐段回调增量，收尾返回完整消息与引用', async () => {
  const deltas: string[] = [];
  const source: CitationSource = {
    ask: async () => ({ answer: '未使用', citations: [] }),
    streamAsk: async (_question, handlers) => {
      handlers.onDelta?.('每周');
      handlers.onDelta?.('全量备份。');
      return { answer: '每周全量备份。', citations: [{ doc: TITLE, text: '这是原始正文。' }] };
    },
    feedback: async () => {},
  };
  const ask = createAskService({
    rag: source,
    locator: locatorOf({ noteId: 'note-a', contentHash: await contentHashOf('这是原始正文。') }),
    notes: notesOf(note()),
    clock,
  });

  const message = await ask.stream('备份怎么做', { onDelta: (text) => deltas.push(text) });

  expect(deltas).toEqual(['每周', '全量备份。']);
  expect(message.answer).toBe('每周全量备份。');
  expect(message.citations[0]).toMatchObject({ noteId: 'note-a', snippet: { start: 0, end: 7 } });
});

test('stream 把外部 AbortSignal 透传给 RAG 流式端口，停止生成能真正中止请求', async () => {
  let seen: AbortSignal | undefined;
  const source: CitationSource = {
    ask: async () => ({ answer: '未使用', citations: [] }),
    streamAsk: async (_question, handlers) => {
      seen = handlers.signal;
      return { answer: '回答', citations: [] };
    },
    feedback: async () => {},
  };
  const ask = createAskService({
    rag: source,
    locator: locatorOf(null),
    notes: notesOf(note()),
    clock,
  });
  const controller = new AbortController();

  await ask.stream('备份怎么做', { signal: controller.signal });

  expect(seen).toBe(controller.signal);
});

test('桥没有流式能力时退回一次性回答，并补发整段增量', async () => {
  const deltas: string[] = [];
  const ask = createAskService({
    rag: rag([]),
    locator: locatorOf(null),
    notes: notesOf(note()),
    clock,
  });

  const message = await ask.stream('备份怎么做', { onDelta: (text) => deltas.push(text) });

  expect(deltas).toEqual(['每周做一次全量备份。']);
  expect(message.answer).toBe('每周做一次全量备份。');
});

test('stream 拒绝空问题，不触碰桥', async () => {
  const source = rag([]);
  const streamAsk = vi.fn();
  const ask = createAskService({
    rag: { ...source, streamAsk },
    locator: locatorOf(null),
    notes: notesOf(note()),
    clock,
  });

  await expect(ask.stream('   ')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  expect(streamAsk).not.toHaveBeenCalled();
});

test('locateMany 一次扫描定位多条引用，重复标题与缺失记录各归其位', async () => {
  const list = vi.fn(async () => [
    recordOf({ noteId: 'note-a' }),
    recordOf({
      noteId: 'note-b',
      publishedTitle: '砚/备份/备份策略-v2.md',
      previousPublishedTitles: ['砚/备份/备份策略-v1.md'],
      contentHash: 'hash-b',
    }),
  ]);
  const read = vi.fn(async (id: string) => {
    if (id === 'note-a') return note();
    if (id === 'note-b') return note({ id: 'note-b', title: '备份策略 v2' });
    throw new Error(`笔记不存在：${id}`);
  });
  const locator = createNoteCitationLocator({
    notes: {
      list: async () => [{ id: 'note-a' }, { id: 'note-b' }],
      read,
    },
    log: { read: async () => null, list },
  });

  await expect(
    locator.locateMany?.(['砚/备份/备份策略-v1.md', TITLE, TITLE, '不存在']),
  ).resolves.toEqual([
    { noteId: 'note-b', contentHash: 'hash-b' },
    { noteId: 'note-a', contentHash: 'hash-at-publish' },
    { noteId: 'note-a', contentHash: 'hash-at-publish' },
    null,
  ]);
  expect(list).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledTimes(2);
});

test('ask 优先用 locateMany 且同一笔记多引用只读一次正文', async () => {
  const locateMany = vi.fn(async () => [
    { noteId: 'note-a', contentHash: 'hash-at-publish' },
    { noteId: 'note-a', contentHash: 'hash-at-publish' },
  ]);
  const locate = vi.fn(async () => null);
  const readNote = vi.fn(async () => note());
  const ask = createAskService({
    rag: rag([
      { doc: TITLE, text: '这是' },
      { doc: TITLE, text: '原始正文。' },
    ]),
    locator: { locate, locateMany },
    notes: { read: readNote },
    clock,
  });

  const message = await ask.ask('备份怎么做');

  expect(message.citations).toHaveLength(2);
  expect(locateMany).toHaveBeenCalledWith([TITLE, TITLE]);
  expect(locate).not.toHaveBeenCalled();
  expect(readNote).toHaveBeenCalledTimes(1);
});

test('stream 透传提示词与回忆给流式端口，回退一次性回答时同样透传', async () => {
  const seen: unknown[] = [];
  const streaming: CitationSource = {
    ask: async () => ({ answer: '未使用', citations: [] }),
    streamAsk: async (_question, handlers) => {
      seen.push(handlers.extraPrompt, handlers.memoryContext);
      return { answer: '流式回答', citations: [] };
    },
    feedback: async () => {},
  };
  const streamAsk = createAskService({
    rag: streaming,
    locator: locatorOf(null),
    notes: notesOf(note()),
    clock,
  });
  await streamAsk.stream('问题', { extraPrompt: '流式提示', memoryContext: '流式记忆' });
  expect(seen).toEqual(['流式提示', '流式记忆']);

  const ragAsk = vi.fn(async () => ({ answer: '一次性回答', citations: [] }));
  const fallback = createAskService({
    rag: { ask: ragAsk, feedback: async () => {} },
    locator: locatorOf(null),
    notes: notesOf(note()),
    clock,
  });
  await fallback.stream('问题', { extraPrompt: '回退提示', memoryContext: '回退记忆' });
  expect(ragAsk).toHaveBeenCalledWith('问题', {
    extraPrompt: '回退提示',
    memoryContext: '回退记忆',
  });
});

test('allowGeneral 透传到流式端口、一次性回退与工具循环', async () => {
  const seen: unknown[] = [];
  const streaming: CitationSource = {
    ask: async () => ({ answer: '未使用', citations: [] }),
    streamAsk: async (_question, handlers) => {
      seen.push(handlers.allowGeneral);
      return { answer: '流式回答', citations: [] };
    },
    feedback: async () => {},
  };
  const streamAsk = createAskService({
    rag: streaming,
    locator: locatorOf(null),
    notes: notesOf(note()),
    clock,
  });
  await streamAsk.stream('问题', { allowGeneral: true });
  expect(seen).toEqual([true]);

  const ragAsk = vi.fn(async () => ({ answer: '一次性回答', citations: [] }));
  const fallback = createAskService({
    rag: { ask: ragAsk, feedback: async () => {} },
    locator: locatorOf(null),
    notes: notesOf(note()),
    clock,
  });
  await fallback.stream('问题', { allowGeneral: true });
  expect(ragAsk).toHaveBeenCalledWith('问题', { allowGeneral: true });

  const run = vi.fn<AgentToolLoop['run']>(async () => ({
    answer: '工具回答',
    citations: [],
    events: [],
    rounds: 1,
    exceeded: false,
  }));
  const withTools = createAskService({
    rag: {
      ask: vi.fn(async () => ({ answer: '未使用', citations: [] })),
      feedback: async () => {},
    },
    locator: locatorOf(null),
    notes: notesOf(note()),
    clock,
    agentTools: () => true,
    toolLoop: { run },
  });
  await withTools.stream('问题一', { allowGeneral: true });
  await withTools.ask('问题二', { allowGeneral: true });
  expect(run.mock.calls[0]?.[0]).toMatchObject({ question: '问题一', allowGeneral: true });
  expect(run.mock.calls[1]?.[0]).toMatchObject({ question: '问题二', allowGeneral: true });
});
