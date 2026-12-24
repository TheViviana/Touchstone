import { expect, test } from 'vitest';
import { buildPanoramaSnapshot } from '@kernel';
import { createMemoryPanoramaStore } from './panorama-store';

test('内存全景存储按项目隔离读写', async () => {
  const store = createMemoryPanoramaStore();
  expect(await store.load('default')).toBeNull();
  const built = buildPanoramaSnapshot({
    projectId: 'proj-1',
    generatedAt: '2026-12-24T12:00:00+08:00',
    notes: [{ noteId: 'note-a', title: 'Alpha', tags: [], body: '正文' }],
  });
  const paths = await store.save(built, '# 全景');
  expect(paths).toEqual({
    jsonPath: 'projects/proj-1/panorama.json',
    markdownPath: 'projects/proj-1/panorama.md',
  });
  expect(await store.load('proj-1')).toEqual(built);
  expect(await store.load('default')).toBeNull();
});
