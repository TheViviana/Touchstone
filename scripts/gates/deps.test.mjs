import assert from 'node:assert/strict';
import test from 'node:test';
import { checkLayerImports, isBareNodeBuiltin } from './deps.mjs';

const rules = (files) =>
  checkLayerImports(files).map((item) => `${item.path}:${item.specifier}:${item.rule}`);

test('services 跨层深相对导入绕过 kernel 公开出口必须被拒绝', () => {
  assert.deepEqual(
    rules([{ path: 'src/services/ask-service.ts', imports: ['../kernel/rag/rag-core'] }]),
    ['src/services/ask-service.ts:../kernel/rag/rag-core:deep-import'],
  );
});

test('services 相对导入到 kernel 公开出口（index）放行', () => {
  assert.deepEqual(
    rules([{ path: 'src/services/ask-service.ts', imports: ['../kernel/index'] }]),
    [],
  );
  assert.deepEqual(rules([{ path: 'src/services/ask-service.ts', imports: ['../kernel'] }]), []);
});

test('services 导入不被允许的层仍报层越界，不因出口规则漏报', () => {
  assert.deepEqual(
    rules([{ path: 'src/services/ask-service.ts', imports: ['../adapters/tauri/fs'] }]),
    ['src/services/ask-service.ts:../adapters/tauri/fs:services!->adapters'],
  );
});

test('同层深相对导入不受公开出口限制', () => {
  assert.deepEqual(rules([{ path: 'src/services/internal/helper.ts', imports: ['./foo'] }]), []);
});

test('kernel 裸导入 Node 内置模块必须被拒绝', () => {
  assert.deepEqual(rules([{ path: 'src/kernel/note.ts', imports: ['fs'] }]), [
    'src/kernel/note.ts:fs:kernel!->external',
  ]);
});

test('kernel 导入 node: 前缀内置模块仍被拒绝（既有行为）', () => {
  assert.deepEqual(rules([{ path: 'src/kernel/note.ts', imports: ['node:fs'] }]), [
    'src/kernel/note.ts:node:fs:kernel!->external',
  ]);
});

test('kernel 导入内置模块子路径 fs/promises 必须被拒绝', () => {
  assert.deepEqual(rules([{ path: 'src/kernel/note.ts', imports: ['fs/promises'] }]), [
    'src/kernel/note.ts:fs/promises:kernel!->external',
  ]);
});

test('ui 裸导入 path 必须被拒绝', () => {
  assert.deepEqual(rules([{ path: 'src/ui/App.tsx', imports: ['path'] }]), [
    'src/ui/App.tsx:path:ui!->external',
  ]);
});

test('adapters 不在零 IO 层，导入 fs 不被本条规则拒绝（保持现状）', () => {
  assert.deepEqual(rules([{ path: 'src/adapters/tauri/fs.ts', imports: ['fs'] }]), []);
});

test('isBareNodeBuiltin 判定：裸内置与子路径真，node: 前缀/相对/别名/第三方假', () => {
  assert.equal(isBareNodeBuiltin('fs'), true);
  assert.equal(isBareNodeBuiltin('fs/promises'), true);
  assert.equal(isBareNodeBuiltin('path'), true);
  assert.equal(isBareNodeBuiltin('node:fs'), false);
  assert.equal(isBareNodeBuiltin('./kernel'), false);
  assert.equal(isBareNodeBuiltin('../kernel/rag/rag-core'), false);
  assert.equal(isBareNodeBuiltin('@kernel'), false);
  assert.equal(isBareNodeBuiltin('react'), false);
  assert.equal(isBareNodeBuiltin('@tauri-apps/api'), false);
});
