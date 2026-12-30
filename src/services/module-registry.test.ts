import { expect, test } from 'vitest';
import {
  BUILTIN_MODULE_MANIFESTS,
  MODULE_KINDS,
  createModuleRegistry,
  type ModuleEntryTable,
  type ModuleManifest,
} from './module-registry';

function manifest(overrides: Partial<ModuleManifest> = {}): ModuleManifest {
  return {
    id: 'importer-markdown',
    kind: 'importer',
    name: 'Markdown 导入器',
    entry: 'importer.markdown',
    ...overrides,
  };
}

function entries(overrides: ModuleEntryTable = {}): ModuleEntryTable {
  return {
    'importer.markdown': () => ({ ok: true }),
    ...overrides,
  };
}

test('内置模块清单覆盖四类内置能力，全部能在装配入口表中解析', async () => {
  const kinds = new Set(BUILTIN_MODULE_MANIFESTS.map((item) => item.kind));
  expect([...kinds].sort()).toEqual([...MODULE_KINDS].sort());
  const table: ModuleEntryTable = Object.fromEntries(
    BUILTIN_MODULE_MANIFESTS.map((item) => [item.entry, () => item.id]),
  );
  const registry = createModuleRegistry({ manifests: BUILTIN_MODULE_MANIFESTS, entries: table });
  const statuses = await registry.list();
  expect(statuses).toHaveLength(BUILTIN_MODULE_MANIFESTS.length);
  expect(statuses.every((item) => item.enabled)).toBe(true);
});

test('校验 ID 唯一、kind 合法、entry 存在：不合格模块禁用并写清原因', async () => {
  const registry = createModuleRegistry({
    manifests: [
      manifest(),
      manifest({ id: 'importer-markdown', entry: 'importer.markdown' }),
      manifest({ id: 'bad-kind', kind: 'plugin', entry: 'importer.markdown' }),
      manifest({ id: 'missing-entry', entry: 'importer.docx' }),
      manifest({ id: 'Bad_ID', entry: 'importer.markdown' }),
      manifest({ id: 'ok-cleaner', kind: 'cleaner', name: '清洗器', entry: 'cleaner.clean' }),
    ],
    entries: entries({ 'cleaner.clean': () => ({ ok: true }) }),
  });

  const statuses = await registry.list();
  const byIndex = statuses.map((item) => ({
    id: item.id,
    enabled: item.enabled,
    reason: item.reason,
  }));
  expect(byIndex).toEqual([
    { id: 'importer-markdown', enabled: true, reason: undefined },
    { id: 'importer-markdown', enabled: false, reason: 'Duplicate module ID: importer-markdown' },
    { id: 'bad-kind', enabled: false, reason: 'Unsupported module kind: plugin' },
    { id: 'missing-entry', enabled: false, reason: 'Entry not found: importer.docx' },
    { id: 'Bad_ID', enabled: false, reason: 'Invalid module ID: Bad_ID' },
    { id: 'ok-cleaner', enabled: true, reason: undefined },
  ]);
});

test('入口工厂抛错只禁用该模块，不影响其他模块，且结果缓存', async () => {
  let calls = 0;
  const registry = createModuleRegistry({
    manifests: [
      manifest(),
      manifest({ id: 'broken-translator', kind: 'translator', entry: 'translator.broken' }),
      manifest({ id: 'ok-rag', kind: 'rag-provider', entry: 'rag.ok' }),
    ],
    entries: {
      'importer.markdown': () => {
        calls += 1;
        return { ok: true };
      },
      'translator.broken': () => {
        throw new Error('缺少端点配置');
      },
      'rag.ok': () => ({ ok: true }),
    },
  });

  const first = await registry.list();
  const second = await registry.list();
  expect(first.map((item) => [item.id, item.enabled])).toEqual([
    ['importer-markdown', true],
    ['broken-translator', false],
    ['ok-rag', true],
  ]);
  expect(first[1]?.reason).toBe('Failed to load: 缺少端点配置');
  expect(second).toEqual(first);
  expect(calls).toBe(1);
});
