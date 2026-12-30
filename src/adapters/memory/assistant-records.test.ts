import { expect, test } from 'vitest';
import {
  createMemoryChatHistoryStore,
  createMemoryConceptRecordStore,
  createMemoryMemoryRecordStore,
  createMemoryVerdictRecordStore,
} from './assistant-records';

test('内存概念存储按笔记隔离，删除后读不到', async () => {
  const store = createMemoryConceptRecordStore();
  await expect(store.load('n1')).resolves.toBeNull();
  await store.save('n1', '{"terms":["A"]}');
  await store.save('n2', '{"terms":["B"]}');
  await expect(store.load('n1')).resolves.toBe('{"terms":["A"]}');
  await store.remove('n1');
  await expect(store.load('n1')).resolves.toBeNull();
  await expect(store.load('n2')).resolves.toBe('{"terms":["B"]}');
});

test('内存对话历史保存后能读回整份快照', async () => {
  const store = createMemoryChatHistoryStore();
  await expect(store.load()).resolves.toBeNull();
  await store.save('{"sessions":[]}');
  await expect(store.load()).resolves.toBe('{"sessions":[]}');
});

test('内存长期回忆保存后能读回整份快照', async () => {
  const store = createMemoryMemoryRecordStore();
  await expect(store.load()).resolves.toBeNull();
  await store.save('{"editor":[],"chat":[]}');
  await expect(store.load()).resolves.toBe('{"editor":[],"chat":[]}');
});

test('内存结论记录保存后能读回整份快照', async () => {
  const store = createMemoryVerdictRecordStore();
  await expect(store.load()).resolves.toBeNull();
  await store.save('{"note-1":{}}');
  await expect(store.load()).resolves.toBe('{"note-1":{}}');
});
