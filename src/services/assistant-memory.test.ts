import { expect, test, vi } from 'vitest';
import type { EmbeddingPort, KeyValueStore, MemoryRecordStore } from '@ports';
import { createMemoryKeyValueStore } from '../adapters/browser/key-value';
import { createMemoryMemoryRecordStore } from '../adapters/memory/assistant-records';
import { createMemoryStore } from './assistant-memory';

function fakeEmbedding(
  vectorOf: (text: string) => number[],
  calls: string[][] = [],
): EmbeddingPort {
  return {
    async embed({ texts }) {
      calls.push([...texts]);
      return { vectors: texts.map(vectorOf), model: 'm', dim: 2 };
    },
  };
}

test('工作区文件：写入落盘，新实例读取不丢；旧 KV 首次迁移并清除旧键', async () => {
  const backend = createMemoryKeyValueStore();
  const legacy = JSON.stringify({
    editor: [
      { id: 'old-1', text: '旧回忆', source: 'collected', updatedAt: '2026-01-01T00:00:00.000Z' },
    ],
  });
  backend.set('touchstone.memories.v1', legacy);
  const records = createMemoryMemoryRecordStore();
  const store = createMemoryStore(backend, { recordStore: records });
  await store.ready();
  expect(store.get('editor')).toMatchObject([{ id: 'old-1', text: '旧回忆' }]);
  // 迁移后文件有数据、旧键已清
  expect(JSON.parse((await records.load())!)).toMatchObject({
    editor: [{ id: 'old-1', text: '旧回忆' }],
  });
  expect(backend.get('touchstone.memories.v1')).toBeNull();

  store.collect('chat', '新偏好');
  store.setAuto('chat', '自动摘要');
  await store.flush();

  // 第二个实例：文件为真相，即使旧键再出现也不覆盖
  backend.set('touchstone.memories.v1', legacy);
  const second = createMemoryStore(backend, { recordStore: records });
  await second.ready();
  expect(second.get('chat').map((item) => item.text)).toEqual(['自动摘要', '新偏好']);
  expect(second.get('editor').map((item) => item.text)).toEqual(['旧回忆']);
  // 幂等：文件存在时不再迁移
  expect(backend.get('touchstone.memories.v1')).not.toBeNull();
});

test('迁移写文件失败时保留旧键与内存值；文件损坏按空处理', async () => {
  const backend = createMemoryKeyValueStore();
  backend.set(
    'touchstone.memories.v1',
    JSON.stringify({ chat: [{ id: 'legacy', text: '保留我', source: 'collected' }] }),
  );
  const failing: MemoryRecordStore = {
    load: async () => null,
    save: vi.fn(async () => {
      throw new Error('磁盘满');
    }),
  };
  const store = createMemoryStore(backend, { recordStore: failing });
  await store.ready();
  expect(store.get('chat')[0]?.text).toBe('保留我');
  expect(backend.get('touchstone.memories.v1')).not.toBeNull();

  const corrupt: MemoryRecordStore = {
    load: async () => '{bad',
    save: vi.fn(async () => undefined),
  };
  const empty = createMemoryStore(createMemoryKeyValueStore(), { recordStore: corrupt });
  await empty.ready();
  expect(empty.get('chat')).toEqual([]);
  expect(empty.collect('chat', '  ')).toBeNull();
});

test('文件读取抛错按缺失处理；remove 落盘；订阅在载入后通知', async () => {
  const backend = createMemoryKeyValueStore();
  const records: MemoryRecordStore = {
    load: vi.fn(async () => {
      throw new Error('boom');
    }),
    save: vi.fn(async () => undefined),
  };
  const store = createMemoryStore(backend, { recordStore: records });
  const listener = vi.fn();
  const off = store.subscribe(listener);
  await store.ready();
  expect(listener).toHaveBeenCalled();
  const entry = store.collect('editor', '可删除');
  store.remove('editor', entry!.id);
  await store.flush();
  expect(JSON.parse(String(vi.mocked(records.save).mock.calls.at(-1)?.[0]))).toEqual({
    editor: [],
    chat: [],
  });
  off();
});

test('向量召回：按相似度排序并缓存向量，新文本自动重算', async () => {
  const backend = createMemoryKeyValueStore();
  const records = createMemoryMemoryRecordStore();
  const store = createMemoryStore(backend, { recordStore: records });
  await store.ready();
  const calls: string[][] = [];
  const embedding = fakeEmbedding((text) => {
    if (text.includes('备份')) return [1, 0];
    if (text.includes('翻译')) return [0, 1];
    return [0.5, 0.5];
  }, calls);
  store.configureRecall({ mode: () => 'vector', embedding });
  store.collect('chat', '我负责每周备份数据库');
  store.collect('chat', '我主要做中英翻译');
  await store.flush();

  const context = await store.contextFor('chat', '备份 恢复');
  expect(context).toContain('备份');
  expect(context.indexOf('备份')).toBeLessThan(context.indexOf('翻译'));
  const cachedCalls = calls.length;
  await store.contextFor('chat', '再问一次翻译');
  // 新查询只嵌入一次 query，条目向量命中缓存不再重复计算
  expect(calls.length).toBe(cachedCalls + 1);
  expect(calls.at(-1)).toEqual(['再问一次翻译']);
  expect(backend.get('touchstone.memory.vectors.v1')).toContain('"');

  // 修改条目文本后哈希变化 → 缓存键失效并补算
  store.setAuto('chat', '改用翻译流程');
  const before = calls.length;
  await store.contextFor('chat', '翻译');
  expect(calls.length).toBe(before + 1);
  expect(store.context('chat', '翻译')).toContain('改用翻译流程');
});

test('向量召回降级：嵌入抛错/形状不符/无 query/关闭模式', async () => {
  const backend = createMemoryKeyValueStore();
  const store = createMemoryStore(backend, { recordStore: createMemoryMemoryRecordStore() });
  await store.ready();
  store.collect('chat', '我偏好先结论后证据');
  store.collect('chat', '我习惯用中文回答');

  // off：不注入
  store.configureRecall({ mode: () => 'off', embedding: fakeEmbedding(() => [1, 0]) });
  await expect(store.contextFor('chat', '结论')).resolves.toBe('');
  expect(store.context('chat')).toBe('');

  // 无 query：全量拼接
  store.configureRecall({ mode: () => 'vector', embedding: fakeEmbedding(() => [1, 0]) });
  const full = await store.contextFor('chat');
  expect(full).toContain('先结论后证据');
  expect(full).toContain('中文回答');

  // 嵌入抛错：回退关键词，不丢失内容
  const failing: EmbeddingPort = {
    embed: vi.fn(async () => {
      throw new Error('oMLX 不可用');
    }),
  };
  store.configureRecall({ mode: () => 'vector', embedding: failing });
  await expect(store.contextFor('chat', '结论')).resolves.toContain('先结论后证据');
  expect(store.context('chat', '结论')).toContain('先结论后证据');

  // 条目向量形状不符：不写坏缓存并回退
  backend.remove('touchstone.memory.vectors.v1');
  const malformed: EmbeddingPort = {
    embed: async ({ texts }) => ({
      vectors: texts.map(() => []),
      model: 'm',
      dim: 0,
    }),
  };
  store.configureRecall({ mode: () => 'vector', embedding: malformed });
  await expect(store.contextFor('chat', '结论')).resolves.toContain('先结论后证据');

  // 查询向量为空：回退
  const emptyQuery: EmbeddingPort = {
    embed: async ({ texts }) => ({
      vectors: texts.map((text) => (text === '结论' ? [] : [1, 0])),
      model: 'm',
      dim: 2,
    }),
  };
  store.configureRecall({ mode: () => 'vector', embedding: emptyQuery });
  await expect(store.contextFor('chat', '结论')).resolves.toContain('先结论后证据');

  // mode 读取抛错回退关键词
  store.configureRecall({
    mode: () => {
      throw new Error('配置损坏');
    },
    embedding: emptyQuery,
  });
  expect(store.context('chat', '结论')).toContain('先结论后证据');
});

test('写入时异步补算向量，失败只丢向量不丢文本', async () => {
  const backend = createMemoryKeyValueStore();
  const store = createMemoryStore(backend, { recordStore: createMemoryMemoryRecordStore() });
  await store.ready();
  const calls: string[][] = [];
  store.configureRecall({ mode: () => 'vector', embedding: fakeEmbedding(() => [1, 0], calls) });
  store.setAuto('chat', '自动摘要');
  await store.flush();
  await vi.waitFor(() => expect(calls.some((batch) => batch.includes('自动摘要'))).toBe(true));

  const failing: EmbeddingPort = {
    embed: vi.fn(async () => {
      throw new Error('离线');
    }),
  };
  store.configureRecall({ mode: () => 'vector', embedding: failing });
  store.setAuto('chat', '离线摘要');
  await store.flush();
  expect(store.get('chat')[0]?.text).toBe('离线摘要');
  // 关键词模式不补算向量
  const keywordCalls = vi.fn();
  store.configureRecall({ mode: () => 'keyword', embedding: { embed: keywordCalls } });
  store.setAuto('chat', '关键词摘要');
  await store.flush();
  expect(keywordCalls).not.toHaveBeenCalled();
});

test('旧 KV 路径未传 recordStore 时保持原有同步行为与上下文格式', async () => {
  const backend: KeyValueStore = createMemoryKeyValueStore();
  const store = createMemoryStore(backend);
  await store.ready();
  store.collect('editor', '长期偏好');
  expect(store.context('editor')).toBe('- 长期偏好');
  expect(store.context('editor', '偏好')).toBe('- 长期偏好');
  expect(store.context('editor', '无关')).toBe('- 长期偏好');
  await expect(store.flush()).resolves.toBeUndefined();
});
