import { expect, test } from 'vitest';
import { deriveSyncState, isPendingSync } from './sync-status';

const published = { status: 'published' as const, contentHash: 'hash-old' };

test('草稿与已撤回笔记不入知识库', () => {
  expect(deriveSyncState({ noteStatus: 'draft', record: null, currentHash: null })).toBe('draft');
  expect(deriveSyncState({ noteStatus: 'cleaned', record: null, currentHash: null })).toBe('draft');
  expect(
    deriveSyncState({
      noteStatus: 'withdrawn',
      record: published,
      currentHash: 'hash-old',
    }),
  ).toBe('draft');
});

test('已审核未发布为待审核；已发布按正文哈希判已同步/已过期', () => {
  expect(deriveSyncState({ noteStatus: 'reviewed', record: null, currentHash: null })).toBe(
    'pending-review',
  );
  expect(
    deriveSyncState({
      noteStatus: 'reviewed',
      record: { status: 'withdrawn', contentHash: 'hash-old' },
      currentHash: 'hash-old',
    }),
  ).toBe('pending-review');
  expect(
    deriveSyncState({ noteStatus: 'reviewed', record: published, currentHash: 'hash-old' }),
  ).toBe('synced');
  expect(
    deriveSyncState({ noteStatus: 'reviewed', record: published, currentHash: 'hash-new' }),
  ).toBe('stale');
  expect(deriveSyncState({ noteStatus: 'reviewed', record: published, currentHash: null })).toBe(
    'synced',
  );
});

test('暂态同步中/失败覆盖派生；发布记录 failed 持久显示失败', () => {
  expect(
    deriveSyncState({
      noteStatus: 'reviewed',
      record: published,
      currentHash: 'hash-new',
      syncing: true,
    }),
  ).toBe('syncing');
  expect(
    deriveSyncState({
      noteStatus: 'reviewed',
      record: published,
      currentHash: 'hash-new',
      failed: true,
    }),
  ).toBe('failed');
  expect(
    deriveSyncState({
      noteStatus: 'reviewed',
      record: { status: 'failed', contentHash: 'hash-old' },
      currentHash: 'hash-old',
    }),
  ).toBe('failed');
  expect(
    deriveSyncState({
      noteStatus: 'draft',
      record: null,
      currentHash: null,
      syncing: true,
    }),
  ).toBe('syncing');
});

test('历史 published 无发布记录保持已同步兼容', () => {
  expect(deriveSyncState({ noteStatus: 'published', record: null, currentHash: null })).toBe(
    'synced',
  );
});

test('待同步筛选口径', () => {
  expect(isPendingSync('pending-review')).toBe(true);
  expect(isPendingSync('stale')).toBe(true);
  expect(isPendingSync('failed')).toBe(true);
  expect(isPendingSync('draft')).toBe(false);
  expect(isPendingSync('synced')).toBe(false);
  expect(isPendingSync('syncing')).toBe(false);
});
