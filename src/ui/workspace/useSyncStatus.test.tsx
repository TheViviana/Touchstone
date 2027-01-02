import { act, renderHook, waitFor } from '@testing-library/react';
import type { Note } from '@kernel';
import { contentHashOf } from '@kernel';
import type { PublishPipeline, PublishRecordView } from '@services';
import { expect, test } from 'vitest';
import { useSyncStatus } from './useSyncStatus';

const pipeline = {} as PublishPipeline;

function note(id: string, body: string, status: Note['status'] = 'reviewed'): Note {
  return {
    id,
    title: id,
    status,
    verdict: 'open',
    tags: [],
    source: { kind: 'manual', path: '', sha256: '', importedAt: 'now' },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: 'now',
    updatedAt: 'now',
    body,
  };
}

function record(noteId: string, contentHash: string): PublishRecordView {
  return {
    noteId,
    docId: `kb-${noteId}`,
    docUuid: `uuid-${noteId}`,
    docPath: `custom-documents/kb-${noteId}.json`,
    publishedTitle: `砚/未分类/${noteId}.md`,
    previousPublishedTitles: [],
    contentHash,
    publishedAt: 'now',
    status: 'published',
  };
}

test('未注入发布管线时返回空状态且不计算哈希', () => {
  const { result } = renderHook(() =>
    useSyncStatus({ records: {}, notes: [note('n1', '正文')], active: null }),
  );
  expect(result.current.states).toEqual({});
  expect(result.current.active).toBeNull();
});

test('派生草稿/待审核/已同步/已过期/历史兼容状态，并支持同步暂态覆盖', async () => {
  const body = '当前值 42。';
  const hash = await contentHashOf(body);
  const notes = [
    note('draft', body, 'draft'),
    note('pending', body),
    note('synced', body),
    note('stale', '当前值 99。'),
    note('legacy', body, 'published'),
  ];
  const records: Record<string, PublishRecordView> = {
    synced: record('synced', hash),
    stale: record('stale', hash),
  };

  const { result } = renderHook(() =>
    useSyncStatus({ publish: pipeline, records, notes, active: notes[2] ?? null }),
  );

  await waitFor(() =>
    expect(result.current.states).toMatchObject({
      draft: 'draft',
      pending: 'pending-review',
      synced: 'synced',
      stale: 'stale',
      legacy: 'synced',
    }),
  );
  expect(result.current.active).toBe('synced');

  act(() => result.current.mark('synced', 'syncing'));
  expect(result.current.states.synced).toBe('syncing');
  expect(result.current.active).toBe('syncing');
  act(() => result.current.mark('synced', 'failed'));
  expect(result.current.states.synced).toBe('failed');
  expect(result.current.active).toBe('failed');
  act(() => result.current.mark('synced', null));
  await waitFor(() => expect(result.current.states.synced).toBe('synced'));
  act(() => result.current.mark('missing', null));
  expect(result.current.states.synced).toBe('synced');
});

test('活动笔记不在列表时仍能派生其同步状态', () => {
  const active = note('solo', '正文');
  const { result } = renderHook(() =>
    useSyncStatus({ publish: pipeline, records: {}, notes: [], active }),
  );
  expect(result.current.states).toEqual({});
  expect(result.current.active).toBe('pending-review');
});
