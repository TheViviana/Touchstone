import { expect, test } from 'vitest';
import type { GenerationRecord } from '@kernel';
import { createMemoryGenerationStore, createMemoryPromptPackStore } from './writing-store';

function record(id: string, createdAt: string): GenerationRecord {
  return {
    version: 1,
    id,
    noteId: 'note-1',
    packId: 'rewrite',
    model: 'm',
    promptHash: 'h',
    durationMs: 10,
    tokenEstimate: 20,
    createdAt,
  };
}

test('内存提示词包存储按 prompts/<id>.yaml 读写并排序列出 id', async () => {
  const store = createMemoryPromptPackStore({ b: 'B', a: 'A' });
  expect(await store.listIds()).toEqual(['a', 'b']);
  expect(await store.load('a')).toBe('A');
  expect(await store.load('missing')).toBeNull();
  await store.save('c', 'C');
  expect(await store.load('c')).toBe('C');
  await expect(store.load('../bad')).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
});

test('内存生成记录按时间倒序读取，损坏记录被跳过', async () => {
  const store = createMemoryGenerationStore({
    '.touchstone/generations/bad.json': 'not-json',
  });
  await store.save(record('gen-old', '2026-12-24T01:00:00.000Z'));
  await store.save(record('gen-new', '2026-12-24T02:00:00.000Z'));
  await store.save(record('gen-same', '2026-12-24T02:00:00.000Z'));
  const list = await store.list();
  expect(list.map((item) => item.id)).toEqual(['gen-same', 'gen-new', 'gen-old']);
  expect(Object.keys(store.snapshot())).toHaveLength(4);
});
