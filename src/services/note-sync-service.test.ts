import type { Note } from '@kernel';
import { expect, test, vi } from 'vitest';
import type { PublishOutcome, PublishPipeline } from './publish-pipeline';
import { createNoteSyncService } from './note-sync-service';
import type { WorkspaceSnapshot, WorkspaceStore } from './workspace-store';

const clock = { now: () => '2027-01-02T09:00:00.000Z' };

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'n1',
    title: '常青笔记',
    status: 'reviewed',
    verdict: 'open',
    tags: [],
    source: { kind: 'manual', path: '', sha256: '', importedAt: clock.now() },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '# 常青笔记\n\n当前值 42。\n',
    ...overrides,
  };
}

function snapshot(
  active: Note | null,
  overrides: Partial<WorkspaceSnapshot> = {},
): WorkspaceSnapshot {
  return {
    status: 'ready',
    notes: active ? [active] : [],
    active,
    query: '',
    dirty: false,
    conflict: false,
    message: '',
    error: null,
    retryDeleteId: null,
    issues: [],
    ...overrides,
  };
}

const outcome = {
  action: 'publish',
  record: {
    noteId: 'n1',
    docId: 'kb-1',
    docUuid: 'uuid-1',
    docPath: 'custom-documents/kb-1.json',
    publishedTitle: '砚/未分类/常青笔记.md',
    previousPublishedTitles: [],
    contentHash: 'hash-new',
    publishedAt: clock.now(),
    status: 'published',
  },
  steps: {
    rebuild: { exitCode: 0 },
    reload: { reloaded: true, loadedFp: 'fp' },
    verify: { drift: false, chunks: 1 },
  },
} as unknown as PublishOutcome;

test('非活动笔记或未审核笔记直接拒绝，不保存也不发布', async () => {
  const save = vi.fn(async () => true);
  const publish = vi.fn();
  const store = {
    getSnapshot: () => snapshot(note({ id: 'n2' })),
    save,
  } as unknown as WorkspaceStore;
  const pipeline = { publish } as unknown as PublishPipeline;
  const sync = createNoteSyncService({ store, publish: pipeline });

  await expect(sync.saveAndPublish('n1')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  expect(save).not.toHaveBeenCalled();
  expect(publish).not.toHaveBeenCalled();

  const draftStore = {
    getSnapshot: () => snapshot(note({ status: 'draft' })),
    save,
  } as unknown as WorkspaceStore;
  const draftSync = createNoteSyncService({ store: draftStore, publish: pipeline });
  await expect(draftSync.saveAndPublish('n1')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  expect(save).not.toHaveBeenCalled();
  expect(publish).not.toHaveBeenCalled();
});

test('先保存成功再发布保存后的最新笔记，并返回结果', async () => {
  const active = note();
  let saved = false;
  const save = vi.fn(async () => {
    saved = true;
    return true;
  });
  const store = {
    getSnapshot: () => snapshot(active, { dirty: !saved }),
    save,
  } as unknown as WorkspaceStore;
  const publish = vi.fn(async () => outcome);
  const sync = createNoteSyncService({ store, publish: { publish } as unknown as PublishPipeline });

  const result = await sync.saveAndPublish('n1', 'zh-Hans');

  expect(save).toHaveBeenCalledTimes(1);
  expect(publish).toHaveBeenCalledWith(active, 'zh-Hans');
  expect(result.note).toEqual(active);
  expect(result.outcome).toBe(outcome);
});

test('保存失败拒绝且不调用发布管线，cause=SAVE_FAILED', async () => {
  const save = vi.fn(async () => false);
  const publish = vi.fn();
  const store = {
    getSnapshot: () => snapshot(note(), { dirty: true, error: '磁盘只读' }),
    save,
  } as unknown as WorkspaceStore;
  const sync = createNoteSyncService({ store, publish: { publish } as unknown as PublishPipeline });

  await expect(sync.saveAndPublish('n1')).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
    cause: 'SAVE_FAILED',
    message: '磁盘只读',
  });
  expect(publish).not.toHaveBeenCalled();
});

test('保存期间继续编辑会再保存一次，发布与磁盘一致的最新正文', async () => {
  const older = note({ body: '# 常青笔记\n\n当前值 42。\n' });
  const newer = note({ body: '# 常青笔记\n\n当前值 99。\n' });
  let saves = 0;
  const save = vi.fn(async () => {
    saves += 1;
    return true;
  });
  const store = {
    getSnapshot: () => snapshot(saves >= 2 ? newer : older, { dirty: saves < 2 }),
    save,
  } as unknown as WorkspaceStore;
  const publish = vi.fn(async () => outcome);
  const sync = createNoteSyncService({ store, publish: { publish } as unknown as PublishPipeline });

  const result = await sync.saveAndPublish('n1');

  expect(save).toHaveBeenCalledTimes(2);
  expect(publish).toHaveBeenCalledWith(newer, expect.any(String));
  expect(result.note.body).toContain('99');
});

test('连续保存仍不干净时拒绝发布，不把未保存正文送进索引', async () => {
  const save = vi.fn(async () => true);
  const publish = vi.fn();
  const store = {
    getSnapshot: () => snapshot(note(), { dirty: true }),
    save,
  } as unknown as WorkspaceStore;
  const sync = createNoteSyncService({ store, publish: { publish } as unknown as PublishPipeline });

  await expect(sync.saveAndPublish('n1')).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
    cause: 'SAVE_FAILED',
  });
  expect(save).toHaveBeenCalledTimes(3);
  expect(publish).not.toHaveBeenCalled();
});
