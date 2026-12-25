import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { findExpiredFlaky, findSkippedCases, registeredFlaky, skipExempted } from './flaky.mjs';

function scan(name, text) {
  const dir = mkdtempSync(join(tmpdir(), 'flaky-'));
  const file = join(dir, name);
  writeFileSync(file, text);
  return findSkippedCases([file]);
}

test('发现 test.skip / test.only / test.fails / xtest', () => {
  const dir = mkdtempSync(join(tmpdir(), 'flaky-'));
  const files = [
    ['a.test.ts', 'test.skip("a", () => {});\n'],
    ['b.test.tsx', 'it.fails("b", () => {});\n'],
    ['c.test.ts', 'xtest("c", () => {});\n'],
    ['d.test.ts', 'test.only("d", () => {});\n'],
  ].map(([name, text]) => {
    const file = join(dir, name);
    writeFileSync(file, text);
    return file;
  });
  assert.deepEqual(
    findSkippedCases(files).map((hit) => hit.line),
    [1, 1, 1, 1],
  );
});

test('干净测试文件没有命中', () => {
  assert.deepEqual(scan('ok.test.ts', 'test("正常用例", () => {});\n'), []);
});

test('登记表里过期的未修复条目被拦截，已修复或未到期放行', () => {
  const table = [
    '| 用例 | 失败率 | 根因 | 负责人 | 到期日 | 状态 |',
    '| --- | --- | --- | --- | --- | --- |',
    '| `a.test.ts > a` | 1/20 | 竞态 | A | 2026-12-30 | 观察中 |',
    '| `b.test.ts > b` | 2/20 | 已修 | B | 2026-12-01 | 已修复（CL-097） |',
    '| `c.test.ts > c` | 1/20 | 未修 | C | 2026-12-01 | 隔离 |',
  ].join('\n');
  const violations = findExpiredFlaky(table, '2026-12-24');
  assert.equal(violations.length, 1);
  assert.equal(violations[0].rule, 'FLAKY_EXPIRED');
  assert.match(violations[0].detail, /c\.test\.ts/);
});

test('已登记且未过期的跳过被放行，过期或未登记者阻断', () => {
  const dir = mkdtempSync(join(tmpdir(), 'flaky-'));
  const file = join(dir, 'a.test.ts');
  writeFileSync(file, 'test.skip("抖动用例", () => {});\n');
  const [hit] = findSkippedCases([file]);
  assert.equal(hit.caseName, '抖动用例');

  const table = [
    '| 用例 | 失败率 | 根因 | 负责人 | 到期日 | 状态 |',
    '| `a.test.ts > 抖动用例` | 2/20 | 竞态 | A | 2026-12-30 | 观察中 |',
  ].join('\n');
  const registrations = registeredFlaky(table);
  assert.equal(skipExempted(hit, registrations, '2026-12-24'), true);
  assert.equal(skipExempted(hit, registrations, '2026-12-31'), false);

  const fixed = registeredFlaky(
    '| `a.test.ts > 抖动用例` | 2/20 | 已修 | A | 2026-12-30 | 已修复（CL-097） |',
  );
  assert.equal(skipExempted(hit, fixed, '2026-12-24'), false);

  const other = findSkippedCases([join(dir, 'b.test.ts')].filter(() => false));
  assert.deepEqual(other, []);
  assert.equal(skipExempted({ ...hit, caseName: '别的用例' }, registrations, '2026-12-24'), false);
});

test('到期日非法时单独报错', () => {
  const table = [
    '| 用例 | 失败率 | 根因 | 负责人 | 到期日 | 状态 |',
    '| x | 1/1 | r | A | 待定 | 观察中 |',
  ].join('\n');
  assert.deepEqual(findExpiredFlaky(table, '2026-12-24'), [
    { rule: 'FLAKY_DUE_INVALID', detail: 'x: 到期日 待定' },
  ]);
});
