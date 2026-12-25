import {
  createAnythingLlmPublisher,
  createMemoryNoteRepository,
  createMemoryPublishStorage,
} from '@adapters';
import type { Note, NoteStatus } from '@kernel';
import { docIdFor } from '@kernel';
import type { PublishRecord, PublishStatus } from '@ports';
import { canPublish, createPublishService, createWorkspaceStore } from '@services';
import { describe, expect, test } from 'vitest';

/**
 * 发布状态矩阵（ADR 0003 修订 · 2026-12-24）：发布态唯一真源是 publish-log。
 * - 笔记 frontmatter 的 `status` 只表达审核流（draft/cleaned/reviewed），不写 `published/withdrawn`；
 * - `rag.*` 字段保留为兼容占位，不参与准入、撤回、删除与引用回跳的判定。
 */

const clock = { now: () => '2026-12-24T09:00:00.000Z' };
const ids = { next: (prefix: string) => `${prefix}-1` };
const TITLE = '砚/未分类/备份策略.md';

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-1',
    title: '备份策略',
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
    body: '# 备份策略\n\n每周做一次全量备份。\n',
    ...overrides,
  };
}

function recordOf(status: PublishStatus): PublishRecord {
  return {
    noteId: 'note-1',
    docId: docIdFor('note-1'),
    docUuid: 'uuid-1',
    docPath: `custom-documents/${docIdFor('note-1')}.json`,
    publishedTitle: TITLE,
    previousPublishedTitles: [],
    contentHash: 'hash-1',
    publishedAt: clock.now(),
    status,
    previousDocPath: null,
  };
}

const NOTE_STATUS_CASES: ReadonlyArray<readonly [NoteStatus, boolean]> = [
  ['draft', false],
  ['cleaned', false],
  ['reviewed', true],
  ['published', true],
  ['withdrawn', false],
];

describe('发布准入矩阵（canPublish 与 publishService 同一口径）', () => {
  test.each(NOTE_STATUS_CASES)('笔记状态 %s → 允许发布=%s', async (status, allowed) => {
    const storage = createMemoryPublishStorage();
    const publisher = createAnythingLlmPublisher({ storage, clock });
    const service = createPublishService({ publisher, log: publisher });

    expect(canPublish(status)).toBe(allowed);
    if (allowed) {
      await expect(service.publish(note({ status }))).resolves.toMatchObject({
        status: 'published',
      });
    } else {
      await expect(service.publish(note({ status }))).rejects.toMatchObject({
        code: 'STATE_INVALID',
      });
      expect(await publisher.list()).toEqual([]);
    }
  });
});

describe('撤回矩阵（只允许 published → withdrawn）', () => {
  test.each([
    ['published', 'ok'],
    ['withdrawn', 'STATE_INVALID'],
    ['failed', 'STATE_INVALID'],
  ] as const)('记录状态 %s → 撤回结果 %s', async (status, outcome) => {
    const storage = createMemoryPublishStorage();
    const publisher = createAnythingLlmPublisher({ storage, clock });
    const service = createPublishService({ publisher, log: publisher });

    if (outcome === 'ok') {
      await publisher.publish({
        note: note(),
        docId: docIdFor('note-1'),
        title: TITLE,
        contentHash: 'hash-1',
      });
      await expect(service.withdraw('note-1')).resolves.toMatchObject({ status: 'withdrawn' });
      // 撤回后标题不再反查：旧答案只能按历史文档展示，不再指向笔记。
      await expect(service.lookupByPublishedTitle(TITLE)).resolves.toBeNull();
    } else {
      await publisher.write(recordOf(status));
      await expect(service.withdraw('note-1')).rejects.toMatchObject({ code: 'STATE_INVALID' });
    }
  });

  test('无发布记录的笔记不能撤回', async () => {
    const storage = createMemoryPublishStorage();
    const publisher = createAnythingLlmPublisher({ storage, clock });
    const service = createPublishService({ publisher, log: publisher });

    await expect(service.withdraw('note-1')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  });
});

describe('标题反查矩阵（仅 published 记录参与回跳）', () => {
  test.each([
    ['published', true],
    ['withdrawn', false],
    ['failed', false],
  ] as const)('记录状态 %s → lookupByPublishedTitle 命中=%s', async (status, hit) => {
    const storage = createMemoryPublishStorage();
    const publisher = createAnythingLlmPublisher({ storage, clock });
    const service = createPublishService({ publisher, log: publisher });
    await publisher.write({
      ...recordOf(status),
      previousPublishedTitles: ['砚/旧标题/备份策略.md'],
    });

    const byCurrent = await service.lookupByPublishedTitle(TITLE);
    const byPrevious = await service.lookupByPublishedTitle('砚/旧标题/备份策略.md');
    expect(Boolean(byCurrent)).toBe(hit);
    expect(Boolean(byPrevious)).toBe(hit);
  });
});

describe('删除守卫兜底矩阵（未注入自动撤回时读 publish-log，不看笔记 frontmatter）', () => {
  const deleteCases: ReadonlyArray<readonly [string, PublishStatus | null, boolean, string]> = [
    ['已发布', 'published', false, '先撤回发布'],
    ['不一致', 'failed', false, '不一致'],
    ['已撤回', 'withdrawn', true, ''],
    ['无记录', null, true, ''],
  ];

  test.each(deleteCases)(
    '发布记录：%s → 允许删除=%s',
    async (_label, status, allowed, errorHint) => {
      const repository = createMemoryNoteRepository([note()], clock);
      const store = createWorkspaceStore({
        repository,
        clock,
        ids,
        publishRecords: async () => (status === null ? [] : [recordOf(status)]),
      });
      await store.load();

      await expect(store.remove('note-1')).resolves.toBe(allowed);
      expect(await repository.list()).toHaveLength(allowed ? 0 : 1);
      if (!allowed) expect(store.getSnapshot().error).toContain(errorHint);
    },
  );

  test('frontmatter 的 rag.docId 不再被当作发布态：记录为 withdrawn 时可删除', async () => {
    const legacy = note({
      status: 'published',
      rag: {
        docId: 'kb-1',
        publishedTitle: TITLE,
        publishedAt: clock.now(),
        contentHash: 'hash-1',
        workspace: 'rag2',
      },
    });
    const repository = createMemoryNoteRepository([legacy], clock);
    const store = createWorkspaceStore({
      repository,
      clock,
      ids,
      publishRecords: async () => [recordOf('withdrawn')],
    });
    await store.load();

    await expect(store.remove('note-1')).resolves.toBe(true);
  });
});
