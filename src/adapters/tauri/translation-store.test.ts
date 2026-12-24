import { expect, test, vi } from 'vitest';
import {
  buildTranslationAlignment,
  renderTranslationMarkdown,
  serializeTranslationAlignment,
} from '@kernel';
import type { FsEntry, FsPort, FsStat } from './fs';
import { createTauriTranslationStore } from './translation-store';

function statOf(path: string, exists: boolean): FsStat {
  return { exists, isFile: exists, isDir: false, size: 0, path };
}

function fakeFs(files = new Map<string, string>(), overrides: Partial<FsPort> = {}): FsPort {
  return {
    readText: vi.fn(async (path: string) => {
      const text = files.get(path);
      if (text === undefined) throw new Error(`missing ${path}`);
      return text;
    }),
    readBytes: vi.fn(async () => new Uint8Array()),
    writeAtomic: vi.fn(async (path: string, contents: string) => {
      files.set(path, contents);
      return { hash: 'h', bytes: contents.length };
    }),
    writeBytes: vi.fn(async () => ({ hash: 'h', bytes: 1 })),
    list: vi.fn(async (): Promise<FsEntry[]> => []),
    stat: vi.fn(async (path: string) => statOf(path, files.has(path))),
    moveFile: vi.fn(async () => true),
    moveToTrash: vi.fn(async () => '.touchstone/trash/x'),
    hashFile: vi.fn(async () => 'h'),
    ...overrides,
  };
}

function record() {
  return buildTranslationAlignment({
    noteId: 'n1',
    lang: '英文',
    mode: 'ai',
    sourceHash: 'hash',
    createdAt: '2026-12-24T00:00:00.000Z',
    source: '甲。',
    segments: [{ index: 0, text: 'A.' }],
  });
}

test('保存先写译文 Markdown 再写对齐映射 JSON，路径都在 translations/<note-id>/ 下', async () => {
  const files = new Map<string, string>();
  const fs = fakeFs(files);
  const store = createTauriTranslationStore(fs);
  const alignment = record();

  const paths = await store.save({ alignment, markdown: renderTranslationMarkdown(alignment) });

  expect(paths).toEqual({
    markdown: 'translations/n1/英文.md',
    mapping: 'translations/n1/英文.json',
  });
  expect(files.get('translations/n1/英文.md')).toBe('A.\n');
  expect(files.get('translations/n1/英文.json')).toBe(serializeTranslationAlignment(alignment));
  expect(fs.writeAtomic).toHaveBeenCalledTimes(2);
  expect(fs.writeAtomic).toHaveBeenNthCalledWith(1, 'translations/n1/英文.md', 'A.\n');
  expect(fs.writeAtomic).toHaveBeenNthCalledWith(
    2,
    'translations/n1/英文.json',
    serializeTranslationAlignment(alignment),
  );
});

test('映射缺失返回 null；映射损坏同样按未命中处理且不读译文', async () => {
  const missing = fakeFs();
  const store = createTauriTranslationStore(missing);
  await expect(store.load('n1', '英文')).resolves.toBeNull();
  expect(missing.readText).not.toHaveBeenCalled();

  const files = new Map<string, string>([
    ['translations/n1/英文.json', 'not json'],
    ['translations/n1/英文.md', 'A.\n'],
  ]);
  const brokenFs = fakeFs(files);
  const broken = createTauriTranslationStore(brokenFs);
  await expect(broken.load('n1', '英文')).resolves.toBeNull();
  expect(brokenFs.readText).toHaveBeenCalledTimes(1);
  expect(brokenFs.readText).toHaveBeenCalledWith('translations/n1/英文.json');
});

test('保存后可完整读回译文与对齐映射', async () => {
  const files = new Map<string, string>();
  const fs = fakeFs(files);
  const store = createTauriTranslationStore(fs);
  const alignment = record();
  await store.save({ alignment, markdown: renderTranslationMarkdown(alignment) });

  const loaded = await store.load('n1', '英文');
  expect(loaded?.markdown).toBe('A.\n');
  expect(loaded?.alignment).toEqual(alignment);
  expect(fs.stat).toHaveBeenCalledWith('translations/n1/英文.json');
});

test('非法 noteId 或语言在触碰文件系统前就被拒绝', async () => {
  const fs = fakeFs();
  const store = createTauriTranslationStore(fs);
  const alignment = record();
  await expect(
    store.save({ alignment: { ...alignment, noteId: '../x' }, markdown: 'A.\n' }),
  ).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
  await expect(store.load('n1', '火星文')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  expect(fs.writeAtomic).not.toHaveBeenCalled();
  expect(fs.stat).not.toHaveBeenCalled();
});
