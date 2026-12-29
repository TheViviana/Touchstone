import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAdrFile, checkAdrIndex, checkAdrNextNumberHint } from './adr.mjs';

const VALID = `# ADR 0001 · 测试条目

- 状态：已接受
- 日期：2026-12-24

正文
`;

const INDEX = `# ADR 索引

| 编号 | 标题 | 状态 |
| ---- | ---- | ---- |
| [ADR 0001](./0001-test.md) | 测试条目 | 已接受 |
`;

test('头部完整且状态在白名单内时通过', () => {
  assert.deepEqual(checkAdrFile('0001-test.md', VALID), []);
  const withNote = VALID.replace('- 状态：已接受', '- 状态：已实施（CL-120）');
  assert.deepEqual(checkAdrFile('0001-test.md', withNote), []);
});

test('缺少标题、状态或日期时分别报错', () => {
  const rules = [
    ...checkAdrFile('0001-test.md', VALID.replace(/^# ADR .*$/m, '# 随便写')).map((v) => v.rule),
    ...checkAdrFile('0001-test.md', VALID.replace('- 状态：已接受\n', '')).map((v) => v.rule),
    ...checkAdrFile('0001-test.md', VALID.replace('- 日期：2026-12-24\n', '')).map((v) => v.rule),
  ];
  assert.ok(rules.includes('ADR_TITLE_INVALID'));
  assert.ok(rules.includes('ADR_STATUS_MISSING'));
  assert.ok(rules.includes('ADR_DATE_MISSING'));
});

test('状态不在白名单时被拦截', () => {
  const violations = checkAdrFile(
    '0001-test.md',
    VALID.replace('- 状态：已接受', '- 状态：已完成'),
  );
  assert.equal(violations.length, 1);
  assert.equal(violations[0].rule, 'ADR_STATUS_INVALID');
});

test('索引缺少某个 ADR 时被拦截', () => {
  const files = [
    { name: '0001-test.md', text: VALID },
    { name: '0002-missing.md', text: VALID.replace('0001', '0002') },
  ];
  const violations = checkAdrIndex(files, INDEX);
  assert.ok(
    violations.some(
      (item) => item.rule === 'ADR_INDEX_MISSING' && item.detail === '0002-missing.md',
    ),
  );
});

test('索引状态与文件头状态不一致时被拦截', () => {
  const files = [{ name: '0001-test.md', text: VALID.replace('- 状态：已接受', '- 状态：已实施') }];
  const violations = checkAdrIndex(files, INDEX);
  assert.deepEqual(
    violations.map((item) => item.rule),
    ['ADR_INDEX_STATUS_MISMATCH'],
  );
});

const INDEX_WITH_HINT = (hint) => `# ADR 索引

> 新增 ADR 顺延编号（下一位 ${hint}），并在本表登记。

| 编号 | 标题 | 状态 |
| ---- | ---- | ---- |
| [ADR 0001](./0001-test.md) | 测试条目 | 已接受 |
`;

test('下一位编号提示与实际连续编号一致时通过', () => {
  assert.deepEqual(checkAdrNextNumberHint([1, 2, 3], INDEX_WITH_HINT('0004')), []);
});

test('下一位编号提示过期时被拦截', () => {
  const violations = checkAdrNextNumberHint([1, 2, 3], INDEX_WITH_HINT('0003'));
  assert.deepEqual(
    violations.map((item) => item.rule),
    ['ADR_NEXT_HINT_STALE'],
  );
  assert.match(violations[0].detail, /0003.*0004/);
});

test('README 缺少下一位编号提示时被拦截', () => {
  const violations = checkAdrNextNumberHint([1, 2], INDEX);
  assert.deepEqual(
    violations.map((item) => item.rule),
    ['ADR_NEXT_HINT_MISSING'],
  );
});

test('编号存在缺口时报 GAP 且期望下一位指向缺口', () => {
  const violations = checkAdrNextNumberHint([1, 3], INDEX_WITH_HINT('0004'));
  const rules = violations.map((item) => item.rule);
  assert.ok(rules.includes('ADR_NUMBER_GAP'), `expected GAP, got ${rules.join(',')}`);
  assert.ok(rules.includes('ADR_NEXT_HINT_STALE'), `expected STALE, got ${rules.join(',')}`);
  assert.ok(violations.some((v) => v.rule === 'ADR_NUMBER_GAP' && v.detail.includes('0002')));
});

test('无任何 ADR 时期望下一位为 0001', () => {
  assert.deepEqual(checkAdrNextNumberHint([], INDEX_WITH_HINT('0001')), []);
  const violations = checkAdrNextNumberHint([], INDEX_WITH_HINT('0002'));
  assert.deepEqual(
    violations.map((item) => item.rule),
    ['ADR_NEXT_HINT_STALE'],
  );
});
