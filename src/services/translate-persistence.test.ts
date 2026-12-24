import { expect, test, vi } from 'vitest';
import { createMemoryNoteRepository, createMemoryTranslationStore } from '@adapters';
import { TouchstoneError, contentHashOf } from '@kernel';
import type { Note, TranslationAlignment } from '@kernel';
import type {
  OnlineTranslatePort,
  TranslateChatPort,
  TranslationPaths,
  TranslationSaveInput,
  TranslationStore,
} from '@ports';
import { createTranslateService } from './translate-service';

const clock = { now: () => '2026-12-24T00:00:00.000Z' };

function note(body: string): Note {
  return {
    id: 'n1',
    title: '测试',
    status: 'draft',
    verdict: 'open',
    tags: [],
    source: { kind: 'manual', path: '', sha256: '', importedAt: clock.now() },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body,
  };
}

function onlinePort(): OnlineTranslatePort {
  return {
    translate: vi.fn(async (text: string, _lang, handlers) => {
      handlers.onProgress?.({ done: 1, total: 1 });
      handlers.onSegment({ index: 0, source: text, text: '译:甲。' });
      handlers.onSegment({ index: 1, source: '乙。', text: '译:乙。' });
      return '译:甲。\n\n译:乙。';
    }),
  };
}

function chatPort(translate: TranslateChatPort['translate']): TranslateChatPort {
  return { translate };
}

function fakeStore(
  overrides: Partial<TranslationStore> = {},
): TranslationStore & { saved: TranslationSaveInput[] } {
  const saved: TranslationSaveInput[] = [];
  return {
    saved,
    save: vi.fn(async (input: TranslationSaveInput): Promise<TranslationPaths> => {
      saved.push(input);
      return {
        markdown: `translations/${input.alignment.noteId}/${input.alignment.lang}.md`,
        mapping: `translations/${input.alignment.noteId}/${input.alignment.lang}.json`,
      };
    }),
    load: vi.fn(async () => null),
    ...overrides,
  };
}

test('AI 翻译完成后写 translations/<note-id>/<lang>.md 与对齐映射，并通知 onSaved', async () => {
  const store = fakeStore();
  const onSaved = vi.fn();
  const service = createTranslateService({
    online: onlinePort(),
    chat: chatPort(async (text) => `译:${text}`),
    store,
    clock,
  });

  await service.start({
    text: '  甲。\n\n乙。  ',
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: () => undefined, onSaved },
  });

  const sourceHash = await contentHashOf('甲。\n\n乙。');
  expect(store.saved).toHaveLength(1);
  expect(store.saved[0]?.alignment).toEqual<TranslationAlignment>({
    version: 1,
    noteId: 'n1',
    lang: '英文',
    mode: 'ai',
    sourceHash,
    createdAt: clock.now(),
    segments: [
      { index: 0, startLine: 1, endLine: 1, source: '甲。', text: '译:甲。' },
      { index: 1, startLine: 3, endLine: 3, source: '乙。', text: '译:乙。' },
    ],
  });
  expect(store.saved[0]?.markdown).toBe('译:甲。\n\n译:乙。\n');
  expect(onSaved).toHaveBeenCalledWith({
    markdown: 'translations/n1/英文.md',
    mapping: 'translations/n1/英文.json',
  });
});

test('联网翻译同样落盘，mode 记为 online', async () => {
  const store = fakeStore();
  const service = createTranslateService({ online: onlinePort(), store, clock });

  await service.start({
    text: '甲。\n\n乙。',
    mode: 'online',
    targetLang: '中文',
    noteId: 'n1',
    handlers: { onSegment: () => undefined },
  });

  expect(store.saved).toHaveLength(1);
  expect(store.saved[0]?.alignment).toMatchObject({
    noteId: 'n1',
    lang: '中文',
    mode: 'online',
    sourceHash: await contentHashOf('甲。\n\n乙。'),
  });
  expect(store.saved[0]?.alignment.segments.map((segment) => segment.index)).toEqual([0, 1]);
});

test('没有 noteId 或未注入存储时跳过落盘，onSaved 不触发', async () => {
  const withoutNote = fakeStore();
  const onSaved = vi.fn();
  const serviceWithStore = createTranslateService({
    online: onlinePort(),
    chat: chatPort(async (text) => `译:${text}`),
    store: withoutNote,
    clock,
  });
  await serviceWithStore.start({
    text: '甲。',
    mode: 'ai',
    targetLang: '英文',
    handlers: { onSegment: () => undefined, onSaved },
  });
  expect(withoutNote.saved).toHaveLength(0);
  expect(onSaved).not.toHaveBeenCalled();

  const serviceWithoutStore = createTranslateService({
    online: onlinePort(),
    chat: chatPort(async (text) => `译:${text}`),
    clock,
  });
  await expect(
    serviceWithoutStore.start({
      text: '甲。',
      mode: 'ai',
      targetLang: '英文',
      noteId: 'n1',
      handlers: { onSegment: () => undefined, onSaved },
    }),
  ).resolves.toBeUndefined();
  expect(onSaved).not.toHaveBeenCalled();
});

test('保存失败按翻译失败处理，已推送的段落仍保留、不触发 onSaved', async () => {
  const store = fakeStore({
    save: vi.fn(async () => {
      throw new TouchstoneError('FILE_ESCAPE', '磁盘不可写');
    }),
  });
  const segments: string[] = [];
  const onSaved = vi.fn();
  const service = createTranslateService({
    online: onlinePort(),
    chat: chatPort(async (text) => `译:${text}`),
    store,
    clock,
  });

  await expect(
    service.start({
      text: '甲。',
      mode: 'ai',
      targetLang: '英文',
      noteId: 'n1',
      handlers: {
        onSegment: (segment) => segments.push(segment.text),
        onSaved,
      },
    }),
  ).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
  expect(segments).toEqual(['译:甲。']);
  expect(onSaved).not.toHaveBeenCalled();
});

test('落盘后原文哈希不变，译文只在 translations/ 下可读', async () => {
  const body = '甲。\n\n乙。';
  const repository = createMemoryNoteRepository([note(body)], clock);
  const before = await repository.hash('n1');
  const store = createMemoryTranslationStore();
  const service = createTranslateService({
    online: onlinePort(),
    chat: chatPort(async (text) => `译:${text}`),
    store,
    clock,
  });

  await service.start({
    text: body,
    mode: 'ai',
    targetLang: '英文',
    noteId: 'n1',
    handlers: { onSegment: () => undefined },
  });

  expect(await repository.hash('n1')).toBe(before);
  expect((await repository.read('n1')).body).toBe(body);
  const saved = await store.load('n1', '英文');
  expect(saved?.markdown).toBe('译:甲。\n\n译:乙。\n');
  expect(saved?.alignment.sourceHash).toBe(await contentHashOf(body));
  expect(saved?.alignment.segments).toHaveLength(2);
});
