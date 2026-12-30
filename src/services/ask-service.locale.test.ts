import type { Note } from '@kernel';
import type { CitationLocator, CitationNoteReader, CitationSource } from '@ports';
import { expect, test, vi } from 'vitest';
import type { AgentToolLoop } from './tool-loop';
import { createAskService } from './ask-service';

const clock = { now: () => '2026-12-23T08:00:00.000Z' };

function note(): Note {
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
      publishedTitle: '砚/备份/备份策略.md',
      publishedAt: clock.now(),
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '这是原始正文。',
  };
}

function locatorOf(target: { noteId: string; contentHash: string | null } | null): CitationLocator {
  return { locate: async () => target };
}

const notesOf = (value: Note): CitationNoteReader => ({ read: async () => value });

test('locale 透传到工具循环、流式端口与一次性回退', async () => {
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
  await withTools.stream('问题一', { locale: 'en' });
  await withTools.ask('问题二', { locale: 'en' });
  expect(run.mock.calls[0]?.[0]).toMatchObject({ question: '问题一', locale: 'en' });
  expect(run.mock.calls[1]?.[0]).toMatchObject({ question: '问题二', locale: 'en' });

  const seen: unknown[] = [];
  const streaming: CitationSource = {
    ask: async () => ({ answer: '未使用', citations: [] }),
    streamAsk: async (_question, handlers: { signal?: AbortSignal; locale?: string }) => {
      seen.push(handlers.locale);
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
  await streamAsk.stream('问题', { locale: 'en' });
  expect(seen).toEqual(['en']);

  const ragAsk = vi.fn(async () => ({ answer: '一次性回答', citations: [] }));
  const fallback = createAskService({
    rag: { ask: ragAsk, feedback: async () => {} },
    locator: locatorOf(null),
    notes: notesOf(note()),
    clock,
  });
  await fallback.stream('问题', { locale: 'en' });
  expect(ragAsk).toHaveBeenCalledWith('问题', { locale: 'en' });
});

test('空问题错误按 locale 本地化，默认简体逐字不变', async () => {
  const service = createAskService({
    rag: {
      ask: vi.fn(async () => ({ answer: '未使用', citations: [] })),
      feedback: async () => {},
    },
    locator: locatorOf(null),
    notes: notesOf(note()),
    clock,
  });
  await expect(service.ask('   ')).rejects.toThrow('问题不能为空');
  await expect(service.ask('   ', { locale: 'zh-Hans' })).rejects.toThrow('问题不能为空');
  await expect(service.ask('   ', { locale: 'zh-Hant' })).rejects.toThrow('問題不能為空');
  await expect(service.ask('   ', { locale: 'en' })).rejects.toThrow('Question cannot be empty');
  await expect(service.stream('   ', { locale: 'zh-Hant' })).rejects.toThrow('問題不能為空');
  await expect(service.stream('   ', { locale: 'en' })).rejects.toThrow('Question cannot be empty');
});
