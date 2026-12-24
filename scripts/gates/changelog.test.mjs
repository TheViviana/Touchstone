import assert from 'node:assert/strict';
import test from 'node:test';
import { checkChangelog, parseEntries } from './changelog.mjs';

function entry(n, extra = '') {
  return [
    `### CL-${String(n).padStart(3, '0')} · 2026-12-24 · 测试 · 条目 ${n}`,
    '',
    '- 依据：x',
    '- 改动文件：y',
    '- 验证命令与结果：z',
    '- 结论：通过',
    '- 遗留项：无',
    extra,
  ].join('\n');
}

test('连续编号且字段齐全时通过', () => {
  const main = `${entry(3)}\n\n${entry(2)}`;
  const archive = { 'docs/changelog/a.md': entry(1) };
  const { violations, latest, entries } = checkChangelog(main, archive);
  assert.deepEqual(violations, []);
  assert.equal(latest, 3);
  assert.equal(entries.length, 3);
});

test('编号缺口与重复都被拦截', () => {
  const main = `${entry(4)}\n\n${entry(2)}\n\n${entry(2)}`;
  const archive = { 'docs/changelog/a.md': entry(1) };
  const rules = checkChangelog(main, archive).violations.map((item) => item.rule);
  assert.ok(rules.includes('CHANGELOG_GAP'));
  assert.ok(rules.includes('CHANGELOG_DUPLICATE'));
});

test('条目未倒序时被拦截', () => {
  const main = `${entry(1)}\n\n${entry(2)}`;
  const rules = checkChangelog(main, {}).violations.map((item) => item.rule);
  assert.ok(rules.includes('CHANGELOG_ORDER'));
});

test('缺少模板字段时被拦截', () => {
  const broken = '### CL-001 · 2026-12-24 · 测试 · 缺字段\n\n- 依据：x\n';
  const violations = checkChangelog(`${broken}${entry(2)}`, {}).violations;
  assert.ok(violations.some((item) => item.rule === 'CHANGELOG_FIELD_MISSING'));
  assert.equal(parseEntries(broken).length, 1);
});
