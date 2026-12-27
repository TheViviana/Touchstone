import { expect, test } from 'vitest';
import { createMemoryConfigStore } from './config';

test('内存配置存储：默认值来自统一默认配置，load 返回副本，save 后保留', async () => {
  const store = createMemoryConfigStore();
  const initial = await store.load();
  expect(initial.llmUrl).toBe('http://127.0.0.1:8000');
  expect(initial.llmModel).toBe('');
  initial.llmUrl = 'http://changed';
  expect((await store.load()).llmUrl).toBe('http://127.0.0.1:8000');

  const saved = await store.save({ ...initial, llmUrl: 'http://127.0.0.1:8001', llmModel: 'qwen' });
  expect(saved.llmUrl).toBe('http://127.0.0.1:8001');
  expect(saved.llmModel).toBe('qwen');
  expect((await store.load()).llmModel).toBe('qwen');
  expect(store.current().llmUrl).toBe('http://127.0.0.1:8001');
});

test('内存配置存储：可注入初始覆盖项', async () => {
  const store = createMemoryConfigStore({ llmModel: 'pre-set' });
  expect((await store.load()).llmModel).toBe('pre-set');
});
