import { expect, test, vi } from 'vitest';
import { buildPanoramaSnapshot, renderPanoramaMarkdown } from '@kernel';
import { createTauriPanoramaStore } from './panorama-store';

function snapshot() {
  return buildPanoramaSnapshot({
    projectId: 'default',
    generatedAt: '2026-12-24T12:00:00+08:00',
    notes: [{ noteId: 'note-a', title: 'Alpha', tags: [], body: '正文' }],
  });
}

test('从 projects/<id>/panorama.json 读取快照，不存在或损坏返回 null', async () => {
  const built = snapshot();
  const fs = {
    readText: vi.fn(async () => JSON.stringify(built)),
    writeAtomic: vi.fn(async () => ({ hash: 'h', bytes: 1 })),
  };
  const store = createTauriPanoramaStore(fs);
  await expect(store.load('default')).resolves.toEqual(built);
  expect(fs.readText).toHaveBeenCalledWith('projects/default/panorama.json');

  fs.readText.mockRejectedValueOnce(new Error('文件不存在'));
  await expect(store.load('default')).resolves.toBeNull();
  fs.readText.mockResolvedValueOnce('坏 JSON');
  await expect(store.load('default')).resolves.toBeNull();
});

test('保存时同时原子写 JSON 与 Markdown，返回两个相对路径', async () => {
  const built = snapshot();
  const markdown = renderPanoramaMarkdown(built);
  const fs = {
    readText: vi.fn(async () => ''),
    writeAtomic: vi.fn(async () => ({ hash: 'h', bytes: 1 })),
  };
  const store = createTauriPanoramaStore(fs);
  const paths = await store.save(built, markdown);
  expect(paths).toEqual({
    jsonPath: 'projects/default/panorama.json',
    markdownPath: 'projects/default/panorama.md',
  });
  expect(fs.writeAtomic).toHaveBeenNthCalledWith(
    1,
    'projects/default/panorama.json',
    expect.stringContaining('"noteId": "note-a"'),
  );
  expect(fs.writeAtomic).toHaveBeenNthCalledWith(2, 'projects/default/panorama.md', markdown);
});
