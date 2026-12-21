import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareGolden, firstDifference, formatGoldenFailure } from './golden.mjs';

test('金样逐字一致时通过', () => {
  const result = compareGolden({
    name: 'markdown.md',
    actual: '# T\n\n正文\n',
    expected: '# T\n\n正文\n',
  });
  assert.deepEqual(result, { ok: true, name: 'markdown.md' });
});

test('单字符差异必须指出行号与两侧内容', () => {
  const result = compareGolden({
    name: 'html.md',
    actual: '# 标题\n\n正文 A\n',
    expected: '# 标题\n\n正文 B\n',
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'golden-mismatch');
  assert.equal(result.line, 3);
  assert.equal(result.expectedLine, '正文 B');
  assert.equal(result.actualLine, '正文 A');
  assert.match(formatGoldenFailure(result), /第 3 行不一致/);
});

test('CRLF 归一化后视为一致', () => {
  assert.equal(firstDifference('a\r\nb\r\n', 'a\nb\n'), null);
});

test('末尾换行差异按逐字一致判定为不一致', () => {
  const result = compareGolden({ name: 'pdf.md', actual: 'a\nb', expected: 'a\nb\n' });
  assert.equal(result.ok, false);
  assert.equal(result.line, 3);
});

test('缺少金样文件时报告 golden-missing', () => {
  const result = compareGolden({ name: 'epub.md', actual: 'x', expected: undefined });
  assert.deepEqual(result, { ok: false, name: 'epub.md', reason: 'golden-missing' });
  assert.match(formatGoldenFailure(result), /缺少 expected\/epub\.md/);
});
