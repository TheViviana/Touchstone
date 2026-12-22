import { createMemoryNoteRepository } from './note-repository';
import type { Note } from '@kernel';
import { expect, test } from 'vitest';

function note(body: string): Note {
  return {
    id: 'n1',
    title: '测试',
    status: 'draft',
    verdict: 'open',
    tags: [],
    source: { kind: 'manual', path: '', sha256: '', importedAt: '2026-12-20T00:00:00Z' },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
    body,
  };
}

test('期望哈希不匹配时拒绝覆盖', async () => {
  const repository = createMemoryNoteRepository([note('A')]);
  await expect(repository.write(note('B'), { expectedHash: 'deadbeef' })).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
});

test('哈希匹配时允许覆盖并返回新哈希', async () => {
  const repository = createMemoryNoteRepository([note('A')]);
  const hash = await repository.hash('n1');
  const result = await repository.write(note('B'), { expectedHash: hash });
  expect(result.hash).not.toBe(hash);
  expect((await repository.read('n1')).body).toBe('B');
});

test('内存仓储不产生损坏笔记，listInvalid 恒为空', async () => {
  const repository = createMemoryNoteRepository([note('A')]);
  expect(await repository.listInvalid()).toEqual([]);
});

test('移动状态写入仓储', async () => {
  const repository = createMemoryNoteRepository([note('A')]);
  await repository.move('n1', 'reviewed');
  expect((await repository.read('n1')).status).toBe('reviewed');
});

test('删除笔记返回回收站路径并从列表消失', async () => {
  const repository = createMemoryNoteRepository([note('A')]);

  const trash = await repository.remove('n1');

  expect(trash).toContain('.touchstone/trash/');
  expect(await repository.list()).toEqual([]);
  await expect(repository.read('n1')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(repository.remove('n1')).rejects.toMatchObject({ code: 'STATE_INVALID' });
});
