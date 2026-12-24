import { expect, test, vi } from 'vitest';
import type { GenerationRecord } from '@kernel';
import type { FsEntry, FsPort, FsStat } from './fs';
import { createTauriGenerationStore, createTauriPromptPackStore } from './writing-store';

function stat(path: string, kind: 'file' | 'dir' | 'none'): FsStat {
  return {
    exists: kind !== 'none',
    isFile: kind === 'file',
    isDir: kind === 'dir',
    size: 1,
    path,
  };
}

function fakeFs(
  files = new Map<string, string>(),
  entries = new Map<string, FsEntry[]>(),
  overrides: Partial<FsPort> = {},
): FsPort {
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
    list: vi.fn(async (path: string) => entries.get(path) ?? []),
    stat: vi.fn(async (path: string) => {
      if (entries.has(path)) return stat(path, 'dir');
      return stat(path, files.has(path) ? 'file' : 'none');
    }),
    moveFile: vi.fn(async () => true),
    moveToTrash: vi.fn(async () => '.touchstone/trash/x'),
    hashFile: vi.fn(async () => 'h'),
    ...overrides,
  };
}

function entry(name: string, kind: 'file' | 'dir' = 'file'): FsEntry {
  return { name, path: name, kind, size: 1 };
}

function record(id: string, createdAt: string): GenerationRecord {
  return {
    version: 1,
    id,
    noteId: 'n1',
    packId: 'rewrite',
    model: 'm',
    promptHash: 'h',
    durationMs: 10,
    tokenEstimate: 20,
    createdAt,
  };
}

test('Tauri 提示词包存储只列出 yaml 文件，读取缺失返回 null，保存走原子写', async () => {
  const files = new Map<string, string>([['prompts/a.yaml', 'A']]);
  const entries = new Map<string, FsEntry[]>([
    ['prompts', [entry('b.yaml'), entry('a.yaml'), entry('note.txt'), entry('dir', 'dir')]],
  ]);
  const fs = fakeFs(files, entries);
  const store = createTauriPromptPackStore(fs);

  expect(await store.listIds()).toEqual(['a', 'b']);
  expect(await store.load('a')).toBe('A');
  await expect(store.load('missing')).resolves.toBeNull();
  expect(fs.stat).toHaveBeenCalledWith('prompts/missing.yaml');
  await store.save('c', 'C');
  expect(fs.writeAtomic).toHaveBeenCalledWith('prompts/c.yaml', 'C');
  await expect(store.load('../escape')).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
});

test('Tauri 生成记录存储原子写盘，目录缺失返回空列表', async () => {
  const fs = fakeFs();
  const store = createTauriGenerationStore(fs);
  await expect(store.list()).resolves.toEqual([]);
  expect(fs.list).not.toHaveBeenCalled();

  const saved = await store.save(record('gen-1', '2026-12-24T01:00:00.000Z'));
  expect(saved).toBe('.touchstone/generations/gen-1.json');
  expect(fs.writeAtomic).toHaveBeenCalledWith(
    '.touchstone/generations/gen-1.json',
    expect.stringContaining('"model": "m"'),
  );
  await expect(store.save({ ...record('bad', 'x'), id: 'bad' })).rejects.toMatchObject({
    code: 'FILE_ESCAPE',
  });
});

test('Tauri 生成记录列表跳过损坏/读取失败与非 JSON，并按时间倒序', async () => {
  const files = new Map<string, string>([
    ['.touchstone/generations/a.json', JSON.stringify(record('gen-a', '2026-12-24T01:00:00.000Z'))],
    ['.touchstone/generations/b.json', JSON.stringify(record('gen-b', '2026-12-24T02:00:00.000Z'))],
    ['.touchstone/generations/c.json', JSON.stringify(record('gen-c', '2026-12-24T02:00:00.000Z'))],
    ['.touchstone/generations/bad.json', 'not-json'],
    ['.touchstone/generations/read-error.json', 'x'],
  ]);
  const entries = new Map<string, FsEntry[]>([
    [
      '.touchstone/generations',
      [
        entry('a.json'),
        entry('b.json'),
        entry('c.json'),
        entry('bad.json'),
        entry('read-error.json'),
        entry('skip.txt'),
        entry('sub', 'dir'),
      ],
    ],
  ]);
  const base = fakeFs(files, entries);
  const readText = vi.fn(async (path: string) => {
    if (path.endsWith('read-error.json')) throw new Error('io');
    const text = files.get(path);
    if (text === undefined) throw new Error(`missing ${path}`);
    return text;
  });
  const store = createTauriGenerationStore({ ...base, readText });
  const list = await store.list();
  expect(list.map((item) => item.id)).toEqual(['gen-c', 'gen-b', 'gen-a']);
});
