import { createMemoryNoteRepository, createMemoryPublishStorage } from '@adapters';
import type { Note } from '@kernel';
import { expect, test, vi } from 'vitest';
import { syncIndexedDocuments } from './indexed-doc-sync';

const clock = { now: () => '2026-12-24T08:00:00.000Z' };
const ids = {
  next: (() => {
    let i = 0;
    return (prefix: string) => `${prefix}-gen-${++i}`;
  })(),
};

function existingNote(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-1',
    title: '已有笔记',
    status: 'published',
    verdict: 'open',
    tags: [],
    source: { kind: 'manual', path: '', sha256: '', importedAt: clock.now() },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: 'kb-existing',
      publishedTitle: '已有笔记.md',
      publishedAt: clock.now(),
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '内容',
    ...overrides,
  };
}

test('已索引 JSON 文档同步为可编辑笔记，已存在的按标题或 docId 跳过，坏数据不阻断', async () => {
  const storage = createMemoryPublishStorage();
  await storage.writeTemp(
    'custom-documents/a.json',
    JSON.stringify({ title: '指南/安装.md', pageContent: '# 安装\n步骤' }),
  );
  await storage.rename('custom-documents/a.json.tmp-1', 'custom-documents/a.json');
  await storage.writeTemp(
    'custom-documents/b.json',
    JSON.stringify({ title: '已有笔记', pageContent: '旧内容' }),
  );
  await storage.rename('custom-documents/b.json.tmp-2', 'custom-documents/b.json');
  await storage.writeTemp(
    'custom-documents/c.json',
    JSON.stringify({ title: '', pageContent: '缺标题' }),
  );
  await storage.rename('custom-documents/c.json.tmp-3', 'custom-documents/c.json');
  await storage.writeTemp('custom-documents/d.json', '{bad json');
  await storage.rename('custom-documents/d.json.tmp-4', 'custom-documents/d.json');
  await storage.writeTemp('custom-documents/ignore.txt', 'x');
  await storage.rename('custom-documents/ignore.txt.tmp-5', 'custom-documents/ignore.txt');
  const repo = createMemoryNoteRepository([existingNote()], clock);

  const first = await syncIndexedDocuments({ storage, repository: repo, clock, ids });
  expect(first).toEqual({ created: 1, skipped: 1, failed: 2 });
  const notes = await repo.list();
  expect(notes.map((note) => note.title)).toContain('指南/安装');

  const second = await syncIndexedDocuments({ storage, repository: repo, clock, ids });
  expect(second.created).toBe(0);
  expect(second.skipped).toBeGreaterThanOrEqual(2);
});

test('发布文档 url 指向已有笔记时按 noteId 跳过，不因标题带路径前缀生成重复笔记', async () => {
  const storage = createMemoryPublishStorage();
  const raw = JSON.stringify({
    title: '砚/未分类/世界人权宣言.md',
    pageContent: '# 世界人权宣言',
    url: 'touchstone://note/note-1',
  });
  await storage.writeTemp('custom-documents/kb-linked.json', raw);
  await storage.rename('custom-documents/kb-linked.json.tmp-1', 'custom-documents/kb-linked.json');
  const repo = createMemoryNoteRepository(
    [
      existingNote({
        id: 'note-1',
        title: '世界人权宣言',
        rag: { ...existingNote().rag, docId: null },
      }),
    ],
    clock,
  );

  const result = await syncIndexedDocuments({ storage, repository: repo, clock, ids });

  expect(result).toEqual({ created: 0, skipped: 1, failed: 0 });
  expect((await repo.list()).map((note) => note.id)).toEqual(['note-1']);
});

test('列表异常或空列表返回零结果', async () => {
  const repo = createMemoryNoteRepository([], clock);
  const empty = await syncIndexedDocuments({
    storage: { list: async () => [], read: async () => null },
    repository: repo,
    clock,
    ids,
  });
  expect(empty).toEqual({ created: 0, skipped: 0, failed: 0 });
  const failing = await syncIndexedDocuments({
    storage: {
      list: async () => {
        throw new Error('denied');
      },
      read: async () => null,
    },
    repository: repo,
    clock,
    ids,
  });
  expect(failing).toEqual({ created: 0, skipped: 0, failed: 0 });
});

test('读取为空或仓库写入失败计入跳过/失败', async () => {
  const repo = createMemoryNoteRepository([], clock);
  const writeSpy = vi.spyOn(repo, 'write').mockRejectedValueOnce(new Error('disk full'));
  const storage = {
    list: async () => ['empty.json', 'fail.json', 'missing.json'],
    read: async (path: string) => {
      if (path.endsWith('empty.json'))
        return JSON.stringify({ title: '空正文', pageContent: '  ' });
      if (path.endsWith('fail.json'))
        return JSON.stringify({ title: '写失败', pageContent: '正文' });
      return null;
    },
  };
  const result = await syncIndexedDocuments({ storage, repository: repo, clock, ids });
  expect(result).toEqual({ created: 0, skipped: 1, failed: 2 });
  writeSpy.mockRestore();
});
