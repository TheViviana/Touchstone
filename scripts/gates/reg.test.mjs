import assert from 'node:assert/strict';
import test from 'node:test';
import { checkMarkers, checkRegRows, parseRegRows } from './reg.mjs';

const DOC = `| 编号 | 场景 | 测试 |
| ---- | ---- | ---- |
| REG-001 | 保存 | \`src/a.test.ts\` |
| REG-002 | 冲突 | 同上 |
`;

test('解析映射表：同上沿用上一行测试文件', () => {
  assert.deepEqual(parseRegRows(DOC), [
    { id: 'REG-001', description: '保存', path: 'src/a.test.ts' },
    { id: 'REG-002', description: '冲突', path: 'src/a.test.ts' },
  ]);
});

test('编号连续、文件存在且包含标记时通过', () => {
  const rows = parseRegRows(DOC);
  const violations = checkRegRows(
    rows,
    () => true,
    () => 'test("REG-001 保存") {}\ntest("REG-002 冲突") {}',
  );
  assert.deepEqual(violations, []);
});

test('编号跳号、重复、文件缺失或测试缺少标记时分别报错', () => {
  const rows = [
    { id: 'REG-001', description: 'a', path: 'src/a.test.ts' },
    { id: 'REG-001', description: 'b', path: 'src/missing.test.ts' },
  ];
  const rules = checkRegRows(
    rows,
    (path) => path !== 'src/missing.test.ts',
    () => 'no marker here',
  ).map((item) => item.rule);
  assert.ok(rules.includes('REG_SEQUENCE'));
  assert.ok(rules.includes('REG_DUPLICATE'));
  assert.ok(rules.includes('REG_FILE_MISSING'));
  assert.ok(rules.includes('REG_MARKER_MISSING'));
});

test('测试里的 REG 标记与文档映射不一致或表外编号时被拦截', () => {
  const rows = parseRegRows(DOC);
  const violations = checkMarkers(
    [
      { id: 'REG-001', file: 'src/a.test.ts' },
      { id: 'REG-002', file: 'src/other.test.ts' },
      { id: 'REG-999', file: 'src/a.test.ts' },
    ],
    rows,
  );
  assert.deepEqual(
    violations.map((item) => item.rule),
    ['REG_MARKER_MISMATCH', 'REG_MARKER_UNKNOWN'],
  );
});
