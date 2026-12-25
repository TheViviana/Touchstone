import { expect, test, vi } from 'vitest';
import type { ConceptRecordStore, KeyValueStore } from '@ports';
import { createConceptNotesService } from './concept-notes';

function memoryStore() {
  const data = new Map<string, string>();
  const store: ConceptRecordStore = {
    load: vi.fn(async (noteId: string) => data.get(noteId) ?? null),
    save: vi.fn(async (noteId: string, text: string) => {
      data.set(noteId, text);
    }),
    remove: vi.fn(async (noteId: string) => {
      data.delete(noteId);
    }),
  };
  return { store, data };
}

function memoryKeyValue(initial: Record<string, string> = {}): KeyValueStore & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get: (key) => data.get(key) ?? null,
    set: (key, value) => {
      data.set(key, value);
    },
    remove: (key) => {
      data.delete(key);
    },
  };
}

test('工作区文件存在时直接解析，不读旧键', async () => {
  const { store, data } = memoryStore();
  data.set('n1', '{"terms":["备份"],"notes":{"备份":"每周全量"}}');
  const legacy = memoryKeyValue({ 'touchstone.concepts.v2.n1': '{"terms":["旧"]}' });
  const service = createConceptNotesService({ store, legacy });

  await expect(service.load('n1')).resolves.toEqual({
    terms: ['备份'],
    notes: { 备份: '每周全量' },
  });
  expect(legacy.get('touchstone.concepts.v2.n1')).toBe('{"terms":["旧"]}');
});

test('文件缺失时把旧 localStorage 记录迁进工作区，写盘成功后才删旧键', async () => {
  const { store, data } = memoryStore();
  const legacy = memoryKeyValue({
    'touchstone.concepts.v2.n1': '{"terms":["备份"],"notes":{"备份":"每周全量"}}',
  });
  const service = createConceptNotesService({ store, legacy });

  await expect(service.load('n1')).resolves.toEqual({
    terms: ['备份'],
    notes: { 备份: '每周全量' },
  });
  expect(data.get('n1')).toBe('{"terms":["备份"],"notes":{"备份":"每周全量"}}');
  expect(legacy.data.has('touchstone.concepts.v2.n1')).toBe(false);
  expect(legacy.data.has('touchstone.concepts.v1.n1')).toBe(false);
});

test('v1 只有解释时按解释反推术语', async () => {
  const { store } = memoryStore();
  const legacy = memoryKeyValue({
    'touchstone.concepts.v1.n1': '{"notes":{"备份":"每周全量"},"removed":["噪音"]}',
  });
  const service = createConceptNotesService({ store, legacy });

  await expect(service.load('n1')).resolves.toEqual({
    terms: ['备份'],
    notes: { 备份: '每周全量' },
  });
  expect(legacy.data.has('touchstone.concepts.v1.n1')).toBe(false);
});

test('迁移写入失败时仍展示旧数据并保留旧键', async () => {
  const store: ConceptRecordStore = {
    load: vi.fn(async () => null),
    save: vi.fn(async () => {
      throw new Error('磁盘只读');
    }),
    remove: vi.fn(async () => undefined),
  };
  const legacy = memoryKeyValue({ 'touchstone.concepts.v2.n1': '{"terms":["备份"]}' });
  const service = createConceptNotesService({ store, legacy });

  await expect(service.load('n1')).resolves.toEqual({ terms: ['备份'], notes: {} });
  expect(legacy.data.has('touchstone.concepts.v2.n1')).toBe(true);
});

test('读取文件抛错按缺失处理；旧键读取抛错或损坏时不迁移', async () => {
  const store: ConceptRecordStore = {
    load: vi.fn(async (noteId: string) => {
      if (noteId === 'broken') throw new Error('权限拒绝');
      return null;
    }),
    save: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
  };
  const legacy = memoryKeyValue({
    'touchstone.concepts.v2.n1': '{oops',
    'touchstone.concepts.v2.n2': '{"terms":[]}',
  });
  const throwing: KeyValueStore = {
    get: (key) => {
      if (key.endsWith('n3')) throw new Error('隐私模式');
      return legacy.get(key);
    },
    set: legacy.set,
    remove: legacy.remove,
  };
  const service = createConceptNotesService({ store, legacy: throwing });

  await expect(service.load('broken')).resolves.toEqual({ terms: [], notes: {} });
  await expect(service.load('n1')).resolves.toEqual({ terms: [], notes: {} });
  await expect(service.load('n2')).resolves.toEqual({ terms: [], notes: {} });
  await expect(service.load('n3')).resolves.toEqual({ terms: [], notes: {} });
  expect(legacy.data.has('touchstone.concepts.v2.n1')).toBe(true);
});

test('删除旧键失败不影响已经落盘的新文件', async () => {
  const { store, data } = memoryStore();
  const legacy = memoryKeyValue({ 'touchstone.concepts.v2.n1': '{"terms":["备份"]}' });
  const service = createConceptNotesService({
    store,
    legacy: {
      get: legacy.get,
      set: legacy.set,
      remove: () => {
        throw new Error('配额满');
      },
    },
  });

  await expect(service.load('n1')).resolves.toEqual({ terms: ['备份'], notes: {} });
  expect(data.get('n1')).toBe('{"terms":["备份"],"notes":{}}');
});

test('没有旧存储时返回空状态；保存前先归一', async () => {
  const { store, data } = memoryStore();
  const service = createConceptNotesService({ store });

  await expect(service.load('n1')).resolves.toEqual({ terms: [], notes: {} });
  await service.save('n1', { terms: [' 备份 ', '备份', '  '], notes: { 备份: '每周全量' } });
  expect(data.get('n1')).toBe('{"terms":["备份"],"notes":{"备份":"每周全量"}}');
});
