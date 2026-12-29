import { createMemoryNoteRepository } from '@adapters';
import type { Note } from '@kernel';
import { TouchstoneError } from '@kernel';
import { expect, test, vi } from 'vitest';
import { createWorkspaceStore, noPublishedRecords } from './workspace-store';

const clock = { now: () => '2026-12-20T00:00:00.000Z' };
const ids = { next: (prefix: string) => `${prefix}-1` };
const deps = { clock, ids, publishRecords: noPublishedRecords };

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

test('删除笔记移入回收站并从列表移除', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, ...deps });
  await store.load();
  await store.open('n1');

  await expect(store.remove('n1')).resolves.toBe(true);

  const snapshot = store.getSnapshot();
  expect(snapshot.notes).toEqual([]);
  expect(snapshot.active).toBeNull();
  expect(snapshot.message).toContain('移入');
  expect(await repository.list()).toEqual([]);
});

test('已发布笔记不能直接删除，给出可操作原因', async () => {
  // 发布状态来自 publish-log（不回写 frontmatter），rag 字段保持空白也必须被拦截。
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => [{ noteId: 'n1', status: 'published' }],
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(false);

  expect(store.getSnapshot().error).toContain('先撤回发布');
  expect(await repository.list()).toHaveLength(1);
});

test('已发布笔记直接删除时先自动撤回再清理删除', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const order: string[] = [];
  const withdraw = vi.fn(async () => {
    order.push('withdraw');
  });
  const purge = vi.fn(async () => {
    order.push('purge');
  });
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => [{ noteId: 'n1', status: 'published' }],
    lifecycle: () => ({ purge }),
    withdraw,
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(true);

  expect(withdraw).toHaveBeenCalledWith('n1');
  expect(purge).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }));
  expect(order).toEqual(['withdraw', 'purge']);
  expect(store.getSnapshot().message).toContain('已撤回发布并删除');
  expect(store.getSnapshot().error).toBeNull();
  expect(await repository.list()).toEqual([]);
});

test('删除时自动撤回失败会保留笔记并显示明确原因', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const purge = vi.fn(async () => undefined);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => [{ noteId: 'n1', status: 'published' }],
    lifecycle: () => ({ purge }),
    withdraw: async () => {
      throw new TouchstoneError('RAG_PUBLISH_FAILED', '索引重建失败');
    },
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(false);

  expect(purge).not.toHaveBeenCalled();
  expect(store.getSnapshot().error).toContain('撤回发布失败，笔记未删除');
  expect(store.getSnapshot().error).toContain('索引重建失败');
  expect(await repository.list()).toHaveLength(1);
});

test('不一致发布记录即使注入了撤回能力也拒绝删除', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const withdraw = vi.fn(async () => undefined);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => [{ noteId: 'n1', status: 'failed' }],
    withdraw,
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(false);
  expect(withdraw).not.toHaveBeenCalled();
  expect(store.getSnapshot().error).toContain('不一致');
  expect(await repository.list()).toHaveLength(1);
});

test('撤回发布后的笔记可以删除', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => [{ noteId: 'n1', status: 'withdrawn' }],
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(true);
  expect(await repository.list()).toEqual([]);
});

test('读取发布记录失败时拒绝删除，避免产生孤儿文档', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => {
      throw new TouchstoneError('STATE_INVALID', 'publish-log 损坏');
    },
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(false);
  expect(store.getSnapshot().error).toContain('无法确认发布状态');
  expect(await repository.list()).toHaveLength(1);
});

test('装配了删除清理时先清理 RAG/导入残留再移入回收站，并给出清理提示', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const purge = vi.fn(async () => undefined);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: async () => [{ noteId: 'n1', status: 'withdrawn' }],
    lifecycle: () => ({ purge }),
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(true);

  expect(purge).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }));
  expect(store.getSnapshot().message).toContain('清理 RAG');
  expect(await repository.list()).toEqual([]);
});

test('清理失败时保留笔记并展示错误，便于重试', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  let attempts = 0;
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
    lifecycle: () => ({
      purge: async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new TouchstoneError('STATE_INVALID', 'publish-log 无法移除');
        }
      },
    }),
  });
  await store.load();

  await expect(store.remove('n1')).resolves.toBe(false);
  expect(store.getSnapshot().error).toContain('publish-log 无法移除');
  expect(store.getSnapshot().error).toContain('重试删除清理');
  expect(store.getSnapshot().retryDeleteId).toBe('n1');
  expect(await repository.list()).toHaveLength(1);

  await expect(store.remove('n1')).resolves.toBe(true);
  expect(store.getSnapshot().retryDeleteId).toBeNull();
  expect(store.getSnapshot().error).toBeNull();
  expect(await repository.list()).toEqual([]);
});
