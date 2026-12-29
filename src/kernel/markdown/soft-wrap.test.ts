import { expect, test } from 'vitest';
import { mergeSoftWraps } from './soft-wrap';

test('段落内软换行合并：中文之间不补空格，英文之间补一个空格，行尾连字符接小写词去连字符', () => {
  expect(mergeSoftWraps('第一行内容\n第二行内容')).toBe('第一行内容第二行内容');
  expect(mergeSoftWraps('The backup runs\nweekly and daily.')).toBe(
    'The backup runs weekly and daily.',
  );
  expect(mergeSoftWraps('The backup runs week-\nly and keeps a full copy.')).toBe(
    'The backup runs weekly and keeps a full copy.',
  );
  expect(mergeSoftWraps('中文行尾\nEnglish word')).toBe('中文行尾 English word');
});

test('上一行以句末标点结尾或空行分隔时不合并，冒号分号仍视为话未说完', () => {
  expect(mergeSoftWraps('第一段结束。\n第二段开始。')).toBe('第一段结束。\n第二段开始。');
  expect(mergeSoftWraps('Done.\nNext line.')).toBe('Done.\nNext line.');
  expect(mergeSoftWraps('第一段结束。\n\n第二段开始。')).toBe('第一段结束。\n\n第二段开始。');
  expect(mergeSoftWraps('如下所示：\n继续说明')).toBe('如下所示：继续说明');
  expect(mergeSoftWraps('结束 。 」\n下一段')).toBe('结束 。 」\n下一段');
});

test('硬换行保留：行尾两空格、行尾反斜杠、<br> 均不合并', () => {
  expect(mergeSoftWraps('第一行  \n第二行')).toBe('第一行  \n第二行');
  expect(mergeSoftWraps('line one\\\nline two')).toBe('line one\\\nline two');
  expect(mergeSoftWraps('第一行<br>\n第二行')).toBe('第一行<br>\n第二行');
  expect(mergeSoftWraps('first<br />\nsecond')).toBe('first<br />\nsecond');
});

test('代码块、表格、列表、引用、标题与缩进块不处理', () => {
  const code = '```ts\nconst a = 1\nconst b = 2\n```';
  expect(mergeSoftWraps(code)).toBe(code);
  expect(mergeSoftWraps('~~~\nline one\nline two\n~~~')).toBe('~~~\nline one\nline two\n~~~');

  const table = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  expect(mergeSoftWraps(table)).toBe(table);

  const list = '- 第一项\n  续行内容\n- 第二项';
  expect(mergeSoftWraps(list)).toBe(list);
  const ordered = '1. 第一项\n2. 第二项';
  expect(mergeSoftWraps(ordered)).toBe(ordered);
  expect(mergeSoftWraps('1、第一项\n2、第二项')).toBe('1、第一项\n2、第二项');

  const quote = '> 引用第一行\n> 引用第二行';
  expect(mergeSoftWraps(quote)).toBe(quote);

  expect(mergeSoftWraps('# 标题\n正文第一行\n正文第二行')).toBe('# 标题\n正文第一行正文第二行');
  expect(mergeSoftWraps('    const indented = true\n    const next = false')).toBe(
    '    const indented = true\n    const next = false',
  );
  expect(mergeSoftWraps('正文行\n- 列表项')).toBe('正文行\n- 列表项');
  expect(mergeSoftWraps('正文行\n1. 有序项')).toBe('正文行\n1. 有序项');
  expect(mergeSoftWraps('正文行\n> 引用行')).toBe('正文行\n> 引用行');
  expect(mergeSoftWraps('正文行\n# 标题')).toBe('正文行\n# 标题');
});

test('围栏代码块结束后恢复普通段落合并，且不误把围栏内反引号当闭合', () => {
  const input = '```\ncode\n```\n第一行\n第二行\n\n> 引用\n引用正文第一行\n引用正文第二行';
  expect(mergeSoftWraps(input)).toBe(
    '```\ncode\n```\n第一行第二行\n\n> 引用\n引用正文第一行引用正文第二行',
  );
  expect(mergeSoftWraps('````\n```\nstill code\n````\nline one\nline two')).toBe(
    '````\n```\nstill code\n````\nline one line two',
  );
});

test('硬换行后的下一段仍可继续合并其后的软换行', () => {
  expect(mergeSoftWraps('第一行  \n第二行\n第三行')).toBe('第一行  \n第二行第三行');
  expect(mergeSoftWraps('line one\\\nline two\nline three')).toBe(
    'line one\\\nline two line three',
  );
});
