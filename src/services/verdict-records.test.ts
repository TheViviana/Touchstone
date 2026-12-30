import { afterEach, expect, test, vi } from 'vitest';
import {
  createBrowserKeyValueStore,
  createMemoryKeyValueStore,
} from '../adapters/browser/key-value';
import { createMemoryVerdictRecordStore } from '../adapters/memory/assistant-records';
import type { VerdictRecordStore } from '@ports';
import { createVerdictRecords, parseVerdictMap } from './verdict-records';

const verdictRecords = createVerdictRecords(createBrowserKeyValueStore());

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

test('结论记录（旧 KV 兼容路径）：保存时清理理由与证据，支持按笔记读取和删除', async () => {
  const listener = vi.fn();
  const off = verdictRecords.subscribe(listener);
  expect(verdictRecords.get('missing')).toBeNull();

  const saved = await verdictRecords.save({
    noteId: 'note-1',
    verdict: 'supported',
    reason: '  与原文一致  ',
    evidence: [' 第 1 页 ', '', '  ', 'https://example.org/a'],
    updatedAt: '2026-12-24T10:00:00.000Z',
    noteHash: '0123456789abcdef',
  });
  expect(saved).toEqual({
    noteId: 'note-1',
    verdict: 'supported',
    reason: '与原文一致',
    evidence: [
      { kind: 'page', text: '第 1 页', locator: '1' },
      { kind: 'url', text: 'https://example.org/a', ref: 'https://example.org/a' },
    ],
    annotations: [],
    history: [
      {
        at: '2026-12-24T10:00:00.000Z',
        verdict: 'supported',
        reason: '与原文一致',
        evidence: [
          { kind: 'page', text: '第 1 页', locator: '1' },
          { kind: 'url', text: 'https://example.org/a', ref: 'https://example.org/a' },
        ],
        annotationCount: 0,
        summary: '创建记录：判定「支持」，带理由，证据 2 条',
      },
    ],
    updatedAt: '2026-12-24T10:00:00.000Z',
    noteHash: '0123456789abcdef',
  });
  expect(verdictRecords.get('note-1')).toEqual(saved);
  expect(verdictRecords.all()['note-1']).toEqual(saved);
  expect(listener).toHaveBeenCalled();

  const defaultTime = await verdictRecords.save({
    noteId: 'note-2',
    verdict: 'open',
    reason: '待补证据',
    evidence: [],
    noteHash: 'not-a-hash',
  });
  expect(defaultTime.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect(defaultTime.noteHash).toBeUndefined();
  expect(verdictRecords.all()['note-2']?.reason).toBe('待补证据');

  await expect(verdictRecords.remove('note-2')).resolves.toBe(true);
  expect(verdictRecords.get('note-2')).toBeNull();
  await expect(verdictRecords.remove('note-2')).resolves.toBe(false);
  off();
});

test('结论记录：损坏 JSON 与非法字段安全回退，原形链键被丢弃', () => {
  window.localStorage.setItem('touchstone.verdicts.v1', '{bad');
  expect(verdictRecords.all()).toEqual({});

  window.localStorage.setItem(
    'touchstone.verdicts.v1',
    JSON.stringify({
      'note-a': {
        verdict: 'invalid',
        reason: 42,
        evidence: [' ok ', 7, ''],
        updatedAt: 9,
      },
      'note-b': null,
      'note-c': {
        verdict: 'refuted',
        reason: '  有误  ',
        evidence: 'not-array',
        updatedAt: '2026-12-24T00:00:00.000Z',
        noteHash: 'zzzz',
      },
      ['__proto__']: { verdict: 'supported' },
    }),
  );
  expect(verdictRecords.get('note-a')).toEqual({
    noteId: 'note-a',
    verdict: 'open',
    reason: '',
    evidence: [{ kind: 'manual', text: 'ok' }],
    annotations: [],
    history: [],
    updatedAt: '',
  });
  expect(verdictRecords.get('note-b')).toMatchObject({
    noteId: 'note-b',
    verdict: 'open',
    reason: '',
    evidence: [],
  });
  expect(verdictRecords.get('note-c')).toEqual({
    noteId: 'note-c',
    verdict: 'refuted',
    reason: '有误',
    evidence: [],
    annotations: [],
    history: [],
    updatedAt: '2026-12-24T00:00:00.000Z',
  });
  expect(verdictRecords.get('constructor')).toBeNull();
});

test('parseVerdictMap 丢弃原形链键、裁剪超长理由与证据并忽略非法指纹', () => {
  const map = parseVerdictMap(
    JSON.parse(
      `{
        "__proto__": { "verdict": "supported", "reason": "x", "evidence": [], "updatedAt": "" },
        "constructor": { "verdict": "supported" },
        "prototype": { "verdict": "supported" },
        "keep": {
          "verdict": "supported",
          "reason": "  ${'a'.repeat(1200)}",
          "evidence": ${JSON.stringify(Array.from({ length: 25 }, (_, index) => `第 ${index} 条`))},
          "updatedAt": "t",
          "noteHash": "0123456789abcdef"
        }
      }`,
    ),
  );
  expect(Object.keys(map)).toEqual(['keep']);
  expect(map['keep']?.reason).toHaveLength(1000);
  expect(map['keep']?.evidence).toHaveLength(20);
  expect(map['keep']?.noteHash).toBe('0123456789abcdef');
  expect(parseVerdictMap(null)).toEqual({});
  expect(parseVerdictMap([])).toEqual({});
});

test('工作区文件模式：从文件恢复，保存与删除都会落盘且发出通知', async () => {
  const backend = createMemoryKeyValueStore();
  const recordStore = createMemoryVerdictRecordStore();
  await recordStore.save(
    JSON.stringify({
      'note-1': {
        noteId: 'note-1',
        verdict: 'refuted',
        reason: '文件里的旧理由',
        evidence: ['第 2 页'],
        updatedAt: '2026-12-25T00:00:00.000Z',
        noteHash: 'fedcba9876543210',
      },
    }),
  );
  const records = createVerdictRecords(backend, { recordStore });
  const listener = vi.fn();
  records.subscribe(listener);
  await records.ready();
  expect(records.get('note-1')).toEqual({
    noteId: 'note-1',
    verdict: 'refuted',
    reason: '文件里的旧理由',
    evidence: [{ kind: 'page', text: '第 2 页', locator: '2' }],
    annotations: [],
    history: [],
    updatedAt: '2026-12-25T00:00:00.000Z',
    noteHash: 'fedcba9876543210',
  });
  expect(listener).toHaveBeenCalled();

  await records.save({
    noteId: 'note-2',
    verdict: 'supported',
    reason: ' 新理由 ',
    evidence: ['第 3 页'],
    updatedAt: '2026-12-25T01:00:00.000Z',
    noteHash: '0000000000000001',
  });
  await records.flush();
  const onDisk = JSON.parse((await recordStore.load()) ?? '{}') as Record<string, unknown>;
  expect(Object.keys(onDisk).sort()).toEqual(['note-1', 'note-2']);
  expect(onDisk['note-2']).toMatchObject({ verdict: 'supported', reason: '新理由' });

  await expect(records.remove('note-1')).resolves.toBe(true);
  await expect(records.remove('note-9')).resolves.toBe(false);
  const afterRemove = JSON.parse((await recordStore.load()) ?? '{}') as Record<string, unknown>;
  expect(Object.keys(afterRemove)).toEqual(['note-2']);
  expect(records.get('note-1')).toBeNull();
});

test('工作区文件模式：文件缺失时迁移旧 KV 并删除旧键；文件存在时不再读旧键', async () => {
  const backend = createMemoryKeyValueStore();
  backend.set(
    'touchstone.verdicts.v1',
    JSON.stringify({
      'note-old': { verdict: 'open', reason: '旧的', evidence: ['旧证据'], updatedAt: 't1' },
    }),
  );
  const recordStore = createMemoryVerdictRecordStore();
  const records = createVerdictRecords(backend, { recordStore });
  await records.ready();
  expect(records.get('note-old')?.reason).toBe('旧的');
  expect(backend.get('touchstone.verdicts.v1')).toBeNull();
  const migrated = JSON.parse((await recordStore.load()) ?? '{}') as Record<string, unknown>;
  expect(migrated['note-old']).toMatchObject({
    reason: '旧的',
    evidence: [{ kind: 'manual', text: '旧证据' }],
  });

  // 文件已存在时以文件为准，不再读取旧键。
  backend.set('touchstone.verdicts.v1', JSON.stringify({ 'note-ignored': { reason: 'x' } }));
  const second = createVerdictRecords(backend, { recordStore });
  await second.ready();
  expect(second.get('note-ignored')).toBeNull();
  expect(second.get('note-old')?.reason).toBe('旧的');
});

test('工作区文件模式：迁移写盘失败保留旧键与内存值，读写失败不丢记录', async () => {
  const backend = createMemoryKeyValueStore();
  backend.set(
    'touchstone.verdicts.v1',
    JSON.stringify({ 'note-legacy': { verdict: 'supported', reason: '旧理由', evidence: [] } }),
  );
  const failingSave: VerdictRecordStore = {
    load: async () => {
      throw new Error('读取失败');
    },
    save: async () => {
      throw new Error('磁盘只读');
    },
  };
  const records = createVerdictRecords(backend, { recordStore: failingSave });
  await records.ready();
  expect(records.get('note-legacy')?.reason).toBe('旧理由');
  expect(backend.get('touchstone.verdicts.v1')).not.toBeNull();
  await expect(
    records.save({ noteId: 'note-new', verdict: 'open', reason: '', evidence: [] }),
  ).rejects.toThrow('磁盘只读');
  expect(records.get('note-new')).toBeNull();
  await expect(records.flush()).resolves.toBeUndefined();
});

test('工作区文件模式：保存失败回滚该条并抛出，删除失败回滚并抛出', async () => {
  const backend = createMemoryKeyValueStore();
  let failWrites = false;
  let saved: string | null = JSON.stringify({
    'note-1': {
      noteId: 'note-1',
      verdict: 'open',
      reason: '原记录',
      evidence: [],
      updatedAt: 't0',
    },
  });
  const recordStore: VerdictRecordStore = {
    load: async () => saved,
    save: async (text) => {
      if (failWrites) throw new Error('磁盘只读');
      saved = text;
    },
  };
  const records = createVerdictRecords(backend, { recordStore });
  await records.ready();
  failWrites = true;
  await expect(
    records.save({ noteId: 'note-1', verdict: 'supported', reason: '新理由', evidence: [] }),
  ).rejects.toThrow('磁盘只读');
  expect(records.get('note-1')).toMatchObject({ verdict: 'open', reason: '原记录' });

  await expect(
    records.save({ noteId: 'note-2', verdict: 'open', reason: '', evidence: [] }),
  ).rejects.toThrow('磁盘只读');
  expect(records.get('note-2')).toBeNull();

  await expect(records.remove('note-1')).rejects.toThrow('磁盘只读');
  expect(records.get('note-1')).toMatchObject({ reason: '原记录' });

  failWrites = false;
  await records.save({ noteId: 'note-1', verdict: 'supported', reason: '新理由', evidence: [] });
  expect(records.get('note-1')).toMatchObject({ verdict: 'supported', reason: '新理由' });
});

test('工作区文件模式：文件内容损坏时视为空映射，不抛错', async () => {
  const backend = createMemoryKeyValueStore();
  const recordStore = createMemoryVerdictRecordStore();
  await recordStore.save('{bad');
  const records = createVerdictRecords(backend, { recordStore });
  await records.ready();
  expect(records.all()).toEqual({});
});

test('保存时把证据解析为结构化条目（笔记/引文/页码），文件里也以结构化对象落盘', async () => {
  const backend = createMemoryKeyValueStore();
  const recordStore = createMemoryVerdictRecordStore();
  const records = createVerdictRecords(backend, { recordStore });
  await records.ready();
  const saved = await records.save({
    noteId: 'note-s',
    verdict: 'refuted',
    reason: '与来源相矛盾',
    evidence: ['[[note-9]] 反例', '> 原文引用', '第 4-5 页', '随手记的说明', ''],
    updatedAt: '2026-12-26T00:00:00.000Z',
  });
  expect(saved.evidence).toEqual([
    { kind: 'note', text: '[[note-9]] 反例', ref: 'note-9' },
    { kind: 'quote', text: '> 原文引用' },
    { kind: 'page', text: '第 4-5 页', locator: '4-5' },
    { kind: 'manual', text: '随手记的说明' },
  ]);
  await records.flush();
  const onDisk = JSON.parse((await recordStore.load()) ?? '{}') as Record<
    string,
    { evidence: unknown }
  >;
  expect(onDisk['note-s']?.evidence).toEqual(saved.evidence);
});

test('句级标注：既有记录追加/删除标注并写历史，缺记录时用主判定建骨架', async () => {
  const backend = createMemoryKeyValueStore();
  const recordStore = createMemoryVerdictRecordStore();
  const records = createVerdictRecords(backend, { recordStore });
  await records.ready();
  await records.save({
    noteId: 'n1',
    verdict: 'refuted',
    reason: '与来源矛盾',
    evidence: ['> 原文'],
    updatedAt: '2026-12-30T00:00:00.000Z',
  });

  const added = await records.saveAnnotation(
    'n1',
    { quote: '  句子甲  ', start: 3, end: 6, verdict: 'supported', reason: ' 有依据 ' },
    'open',
  );
  expect(added.verdict).toBe('refuted');
  expect(added.reason).toBe('与来源矛盾');
  expect(added.annotations).toHaveLength(1);
  expect(added.annotations[0]).toMatchObject({
    quote: '句子甲',
    start: 3,
    end: 6,
    verdict: 'supported',
    reason: '有依据',
  });
  expect(added.annotations[0]?.id).toMatch(/^ann-/);
  expect(added.history.at(-1)?.summary).toBe('添加句级标注（共 1 处）');
  expect(added.history.at(-1)?.annotationCount).toBe(1);

  const fresh = await records.saveAnnotation(
    'n2',
    { quote: '整段主张', verdict: 'refuted' },
    'refuted',
  );
  expect(fresh).toMatchObject({ noteId: 'n2', verdict: 'refuted', reason: '', evidence: [] });
  expect(fresh.annotations[0]).toMatchObject({ quote: '整段主张', start: 0, end: 4, reason: '' });
  expect(fresh.history[0]?.summary).toBe('创建记录：判定「证伪」，句级标注 1 处');

  const removed = await records.removeAnnotation('n1', added.annotations[0]?.id ?? '');
  expect(removed.annotations).toEqual([]);
  expect(removed.history.at(-1)?.summary).toBe('移除全部句级标注');
  await records.flush();
  const onDisk = JSON.parse((await recordStore.load()) ?? '{}') as Record<
    string,
    { annotations: unknown[] }
  >;
  expect(onDisk['n1']?.annotations).toEqual([]);
  expect(onDisk['n2']?.annotations).toHaveLength(1);
});

test('句级标注与旧 KV 路径：输入校验、找不到标注与超上限抛出可读错误', async () => {
  const backend = createMemoryKeyValueStore();
  const recordStore = createMemoryVerdictRecordStore();
  const records = createVerdictRecords(backend, { recordStore });
  await records.ready();
  await expect(records.saveAnnotation('n1', { quote: '   ', verdict: 'open' })).rejects.toThrow(
    '句级标注文本不能为空',
  );
  await expect(records.removeAnnotation('missing', 'ann-1')).rejects.toThrow('未找到结论记录');
  await records.saveAnnotation('n1', { quote: '句子', verdict: 'open' });
  await expect(records.removeAnnotation('n1', 'ann-missing')).rejects.toThrow(
    '未找到要删除的句级标注',
  );

  const full = Array.from({ length: 100 }, (_, i) => ({ id: `ann-${i}`, quote: `句${i}` }));
  await recordStore.save(
    JSON.stringify({
      full: { verdict: 'open', reason: '', evidence: [], annotations: full, updatedAt: 't' },
    }),
  );
  const capped = createVerdictRecords(backend, { recordStore });
  await capped.ready();
  await expect(capped.saveAnnotation('full', { quote: '再来', verdict: 'open' })).rejects.toThrow(
    '最多保留 100 条',
  );

  // 旧 KV 兼容路径同样支持标注读写与删除。
  const legacy = createVerdictRecords(createBrowserKeyValueStore());
  const saved = await legacy.saveAnnotation('legacy', {
    quote: '旧路径句子',
    verdict: 'supported',
  });
  expect(saved.verdict).toBe('open');
  expect(saved.annotations).toHaveLength(1);
  const after = await legacy.removeAnnotation('legacy', saved.annotations[0]?.id ?? '');
  expect(after.annotations).toEqual([]);
  expect(after.history).toHaveLength(2);
});

test('句级标注写入失败回滚内存且不丢历史；保存相同内容不追加历史', async () => {
  const backend = createMemoryKeyValueStore();
  let fail = false;
  let saved: string | null = JSON.stringify({
    n1: {
      noteId: 'n1',
      verdict: 'open',
      reason: '旧',
      evidence: [],
      annotations: [
        {
          id: 'ann-old',
          quote: '旧句',
          start: 0,
          end: 2,
          verdict: 'open',
          reason: '',
          createdAt: 't',
          updatedAt: 't',
        },
      ],
      history: [
        {
          at: 't',
          verdict: 'open',
          reason: '旧',
          evidence: [],
          annotationCount: 1,
          summary: '旧历史',
        },
      ],
      updatedAt: 't',
    },
  });
  const recordStore: VerdictRecordStore = {
    load: async () => saved,
    save: async (text) => {
      if (fail) throw new Error('磁盘只读');
      saved = text;
    },
  };
  const records = createVerdictRecords(backend, { recordStore });
  await records.ready();
  fail = true;
  await expect(
    records.saveAnnotation('n1', { quote: '新句', verdict: 'supported' }),
  ).rejects.toThrow('磁盘只读');
  expect(records.get('n1')?.annotations.map((item) => item.id)).toEqual(['ann-old']);
  expect(records.get('n1')?.history).toHaveLength(1);
  await expect(records.removeAnnotation('n1', 'ann-old')).rejects.toThrow('磁盘只读');
  expect(records.get('n1')?.annotations).toHaveLength(1);

  fail = false;
  const same = await records.save({
    noteId: 'n1',
    verdict: 'open',
    reason: '旧',
    evidence: [],
    updatedAt: 't2',
  });
  expect(same.history).toHaveLength(1);
  const changed = await records.save({
    noteId: 'n1',
    verdict: 'supported',
    reason: '旧',
    evidence: [],
    updatedAt: 't3',
  });
  expect(changed.history).toHaveLength(2);
  expect(changed.history.at(-1)?.summary).toBe('判定「待验证」→「支持」');
});

test('句级标注校验错误按 locale 本地化，缺省保持简体', async () => {
  const records = createVerdictRecords(createMemoryKeyValueStore());
  await expect(
    records.saveAnnotation('n1', { quote: '   ', verdict: 'open' }, 'open', 'en'),
  ).rejects.toThrow('The annotation text cannot be empty');
  await expect(records.removeAnnotation('missing', 'ann-1', 'en')).rejects.toThrow(
    'No verdict record was found',
  );
  await records.saveAnnotation('n1', { quote: '句子', verdict: 'open' }, 'open', 'zh-Hant');
  await expect(records.removeAnnotation('n1', 'ann-missing', 'zh-Hant')).rejects.toThrow(
    '找不到要刪除的句級標註',
  );
  await expect(records.saveAnnotation('n1', { quote: '   ', verdict: 'open' })).rejects.toThrow(
    '句级标注文本不能为空',
  );
});
