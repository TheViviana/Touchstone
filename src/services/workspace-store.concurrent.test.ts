import { createMemoryNoteRepository } from '@adapters';
import type { Note } from '@kernel';
import { TouchstoneError } from '@kernel';
import { expect, test, vi } from 'vitest';
import { createWorkspaceStore, noPublishedRecords } from './workspace-store';

const clock = { now: () => '2026-12-20T00:00:00.000Z' };
const ids = { next: (prefix: string) => `${prefix}-1` };

function sample(overrides: Partial<Note> = {}): Note {
  return {
    id: 'n1',
    title: '备份策略',
    status: 'draft',
    verdict: 'open',
    tags: ['备份'],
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
    body: '每周做一次全量备份。',
    ...overrides,
  };
}

test('保存写盘期间的新编辑不会被旧快照覆盖，也不会被误标为已保存', async () => {
  const base = createMemoryNoteRepository([sample()], clock);
  let release: (() => void) | null = null;
  let blocked = true;
  const repository = {
    ...base,
    async write(note: Note, options?: { expectedHash?: string }) {
      if (blocked) {
        blocked = false;
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return base.write(note, options);
    },
  };
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
  });
  await store.load();
  await store.open('n1');

  store.updateBody('第一次编辑');
  const saving = store.save();
  store.updateBody('保存期间的新编辑');
  await vi.waitFor(() => expect(release).not.toBeNull());
  release!();
  await expect(saving).resolves.toBe(true);

  const snapshot = store.getSnapshot();
  expect(snapshot.active?.body).toBe('保存期间的新编辑');
  expect(snapshot.dirty).toBe(true);
  expect((await base.read('n1')).body).toBe('第一次编辑');

  await expect(store.save()).resolves.toBe(true);
  expect(store.getSnapshot().dirty).toBe(false);
  expect((await base.read('n1')).body).toBe('保存期间的新编辑');
});

test('并发保存串行执行，不产生伪冲突也不丢最后一次修改', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
  });
  await store.load();
  await store.open('n1');

  store.updateBody('并发保存');
  const [first, second] = await Promise.all([store.save(), store.save()]);

  expect([first, second]).toEqual([true, true]);
  expect(store.getSnapshot().conflict).toBe(false);
  expect((await repository.read('n1')).body).toBe('并发保存');
});

test('没有打开笔记时保存直接成功，不触发写盘', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const write = vi.spyOn(repository, 'write');
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
  });
  await store.load();

  await expect(store.save()).resolves.toBe(true);
  expect(write).not.toHaveBeenCalled();
});

test('写盘期间保留新编辑时列表同步为刚落盘的版本', async () => {
  const base = createMemoryNoteRepository([sample()], clock);
  let release: (() => void) | null = null;
  let blocked = true;
  const repository = {
    ...base,
    async write(note: Note, options?: { expectedHash?: string }) {
      if (blocked) {
        blocked = false;
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return base.write(note, options);
    },
  };
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
  });
  await store.load();
  await store.open('n1');

  store.updateBody('第一次编辑');
  const saving = store.save();
  store.updateBody('保存期间的新编辑');
  await vi.waitFor(() => expect(release).not.toBeNull());
  release!();
  await expect(saving).resolves.toBe(true);

  const persisted = store.getSnapshot().notes.find((note) => note.id === 'n1');
  expect(persisted?.body).toBe('第一次编辑');
  expect(store.getSnapshot().active?.body).toBe('保存期间的新编辑');
  expect(store.getSnapshot().dirty).toBe(true);
});

test('笔记没有未保存修改时保存不重复写盘', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const write = vi.spyOn(repository, 'write');
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
  });
  await store.load();
  await store.open('n1');

  await expect(store.save()).resolves.toBe(true);
  expect(write).not.toHaveBeenCalled();
});

test('写盘出现非冲突错误时保留未保存状态并给出失败信息', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  vi.spyOn(repository, 'write').mockRejectedValueOnce(
    new TouchstoneError('FILE_ESCAPE', '磁盘已满'),
  );
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
  });
  await store.load();
  await store.open('n1');
  store.updateBody('写不进去的内容');

  await expect(store.save()).resolves.toBe(false);
  const snapshot = store.getSnapshot();
  expect(snapshot.dirty).toBe(true);
  expect(snapshot.conflict).toBe(false);
  expect(snapshot.error).toBe('磁盘已满');
  expect(snapshot.message).toBe('保存失败');
});
