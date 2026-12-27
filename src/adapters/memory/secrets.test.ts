import { expect, test } from 'vitest';
import { createMemorySecretStore } from './secrets';

test('内存凭据存储：各字段独立保存、查询与清除，不落盘', async () => {
  const store = createMemorySecretStore();
  expect(await store.hasLlmKey()).toBe(false);
  await store.setLlmKey('sk-llm');
  expect(await store.hasLlmKey()).toBe(true);
  await store.clearLlmKey();
  expect(await store.hasLlmKey()).toBe(false);

  await store.setMineruKey('sk-mineru');
  await store.setImageKey('sk-image');
  await store.setTtsKey('sk-tts');
  await store.setSttKey('sk-stt');
  expect(await store.hasMineruKey()).toBe(true);
  expect(await store.hasImageKey()).toBe(true);
  expect(await store.hasTtsKey()).toBe(true);
  expect(await store.hasSttKey()).toBe(true);
  await store.clearMineruKey();
  await store.clearImageKey();
  await store.clearTtsKey();
  await store.clearSttKey();
  expect(await store.hasMineruKey()).toBe(false);
  expect(await store.hasImageKey()).toBe(false);
  expect(await store.hasTtsKey()).toBe(false);
  expect(await store.hasSttKey()).toBe(false);
});
