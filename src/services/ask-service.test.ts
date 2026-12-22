import type { Note } from '@kernel';
import { contentHashOf } from '@kernel';
import type { CitationDocument, CitationLocator, CitationNoteReader, CitationSource } from '@ports';
import { expect, test, vi } from 'vitest';
import { askWithCitations, createAskService, markHistoricalDocument } from './ask-service';

const clock = { now: () => '2026-12-23T08:00:00.000Z' };
const TITLE = '金石/备份/备份策略.md';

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
