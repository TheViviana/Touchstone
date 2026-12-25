import { expect, test } from 'vitest';
import {
  createKeyValueChatHistoryStore,
  createKeyValueConceptRecordStore,
} from './assistant-records';
import { createMemoryKeyValueStore } from './key-value';

test('浏览器概念存储落到 localStorage 键，按笔记隔离', async () => {
  const keyValue = createMemoryKeyValueStore();
  const store = createKeyValueConceptRecordStore(keyValue);

  await expect(store.load('n1')).resolves.toBeNull();
  await store.save('n1', '{"terms":["A"]}');
  expect(keyValue.get('touchstone.records.concepts.n1.json')).toBe('{"terms":["A"]}');
  await expect(store.load('n2')).resolves.toBeNull();
  await store.remove('n1');
  await expect(store.load('n1')).resolves.toBeNull();
});

test('浏览器对话历史整份保存到固定键', async () => {
  const keyValue = createMemoryKeyValueStore();
  const store = createKeyValueChatHistoryStore(keyValue);

  await expect(store.load()).resolves.toBeNull();
  await store.save('{"sessions":[]}');
  expect(keyValue.get('touchstone.records.chat')).toBe('{"sessions":[]}');
  await expect(store.load()).resolves.toBe('{"sessions":[]}');
});
