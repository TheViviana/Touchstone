import { expect, test } from 'vitest';
import { buildTranslationAlignment, renderTranslationMarkdown } from '@kernel';
import type { TranslationAlignment } from '@kernel';
import { createMemoryTranslationStore } from './translation-store';

function alignment(lang = '英文') {
  return buildTranslationAlignment({
    noteId: 'n1',
    lang,
    mode: 'ai',
    sourceHash: 'hash',
    createdAt: '2026-12-24T00:00:00.000Z',
    source: '甲。',
    segments: [{ index: 0, text: 'A.' }],
  });
}

test('保存后可按 noteId 与语言读回译文与对齐映射，并返回相对路径', async () => {
  const store = createMemoryTranslationStore();
  const record = alignment();
  const paths = await store.save({
    alignment: record,
    markdown: renderTranslationMarkdown(record),
  });
  expect(paths).toEqual({
    markdown: 'translations/n1/英文.md',
    mapping: 'translations/n1/英文.json',
  });
  const loaded = await store.load('n1', '英文');
  expect(loaded?.markdown).toBe('A.\n');
  expect(loaded?.alignment).toEqual(record);
});

test('未写入的语言返回 null；映射损坏也按未命中处理', async () => {
  const store = createMemoryTranslationStore();
  await expect(store.load('n1', '日文')).resolves.toBeNull();

  const broken = createMemoryTranslationStore({
    'translations/n1/日文.json': 'not json',
    'translations/n1/日文.md': '訳。\n',
  });
  await expect(broken.load('n1', '日文')).resolves.toBeNull();
});

test('非法 noteId 或语言在写入前就被拒绝', async () => {
  const store = createMemoryTranslationStore();
  const record = alignment();
  await expect(
    store.save({ alignment: { ...record, noteId: '../x' }, markdown: 'A.\n' }),
  ).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
  await expect(
    store.save({
      alignment: { ...record, lang: '火星文' as TranslationAlignment['lang'] },
      markdown: 'A.\n',
    }),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(store.load('a/b', '中文')).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
});
