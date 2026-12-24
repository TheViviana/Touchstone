import { expect, test } from 'vitest';
import { restoreBlockToBody } from '@kernel';
import { cleanMarkdown } from './markdown-clean';

test('去页眉页脚与独立页码，记录可恢复删除块并保留原文锚点', () => {
  const body = [
    '产品手册',
    '第一段正文。',
    '第一段第二行。',
    '1',
    '',
    '产品手册 2',
    '第二段正文。',
    '第二段第二行。',
    '第二段第三行。',
    '3 / 10',
    '',
    '产品手册 3',
    '第三段正文。',
    '第三段第二行。',
    '第三段第三行。',
    '- 2 -',
    '',
  ].join('\n');

  const cleaned = cleanMarkdown(body);

  expect(cleaned.body).not.toContain('产品手册');
  expect(cleaned.body).not.toContain('3 / 10');
  expect(cleaned.body).not.toContain('- 2 -');
  expect(cleaned.body).toContain('第一段正文。第一段第二行。');
  expect(cleaned.body).toContain('第二段正文。第二段第二行。第二段第三行。');
  // 清洗后三处相似页眉 + 两个页码都作为删除块可查看。
  const headerBlocks = cleaned.removedBlocks.filter((block) => block.kind === 'header-footer');
  expect(headerBlocks).toHaveLength(3);
  expect(headerBlocks.every((block) => block.confirmed === false)).toBe(true);
  expect(cleaned.removedBlocks.filter((block) => block.kind === 'page-number')).toHaveLength(3);
  expect(cleaned.sourceBody).not.toContain('产品手册');
  expect(cleaned.sourceBody).toContain('第一段正文。\n第一段第二行。\n');
});

test('合并断行：中文直连、英文补空格、连字符拆行去连字符，不碰列表/表格/代码块/硬换行', () => {
  const body = [
    '# 标题',
    '这是一句被',
    '折断的中文。',
    'This is a',
    'wrapped line.',
    'inter-',
    'national',
    '硬换行  ',
    '下一行',
    '- 列表项一',
    '- 列表项二',
    '| A | B |',
    '| - | - |',
    '| 1 | 2 |',
    '```ts',
    'const a =',
    '  1;',
    '```',
    '> 引用第一行',
    '> 引用第二行',
    '',
  ].join('\n');

  const cleaned = cleanMarkdown(body);

  expect(cleaned.body).toContain('这是一句被折断的中文。');
  expect(cleaned.body).toContain('This is a wrapped line.');
  expect(cleaned.body).toContain('international');
  expect(cleaned.body).not.toContain('inter-');
  expect(cleaned.body).toContain('硬换行  \n下一行');
  expect(cleaned.body).toContain('- 列表项一\n- 列表项二');
  expect(cleaned.body).toContain('| A | B |\n| - | - |\n| 1 | 2 |');
  expect(cleaned.body).toContain('```ts\nconst a =\n  1;\n```');
  expect(cleaned.body).toContain('> 引用第一行\n> 引用第二行');
  expect(cleaned.mergedLines).toBeGreaterThanOrEqual(3);
});

test('frontmatter、数学块、HTML 注释与缩进代码不会被当作页眉页码或断行合并', () => {
  const body = [
    '---',
    'title: 我的标题',
    'date: 2026-12-24',
    '---',
    '',
    '$$',
    'a +',
    'b',
    '$$',
    '',
    '<!-- 注释第一行',
    '注释第二行 -->',
    '',
    '    缩进代码第一行',
    '    缩进代码第二行',
    '',
    '正文第一行',
    '  正文第二行',
    '',
  ].join('\n');

  const cleaned = cleanMarkdown(body);

  expect(cleaned.body).toContain('---\ntitle: 我的标题\ndate: 2026-12-24\n---');
  expect(cleaned.body).toContain('$$\na +\nb\n$$');
  expect(cleaned.body).toContain('<!-- 注释第一行\n注释第二行 -->');
  expect(cleaned.body).toContain('    缩进代码第一行\n    缩进代码第二行');
  expect(cleaned.body).toContain('正文第一行正文第二行');
  expect(cleaned.removedBlocks).toHaveLength(0);
});

test('相邻重复行与句末标点行不当页眉页脚删除，重复行距离够远才删', () => {
  const body = [
    '注意安全',
    '注意安全',
    '',
    '这一段结尾有标点。',
    '这一段结尾有标点。',
    '',
    '填充一',
    '填充二',
    '',
    '注意安全',
    '填充三',
    '',
    '这一段结尾有标点。',
    '',
  ].join('\n');

  const cleaned = cleanMarkdown(body);

  expect(cleaned.removedBlocks).toHaveLength(0);
  expect(cleaned.body).toContain('注意安全注意安全');
});

test('删除块按 outputOffset 原位恢复：页眉回到文首、页脚回到原文位置', () => {
  const body = [
    '页眉 2026',
    '第一段第一行',
    '第一段第二行',
    '',
    '正文继续',
    '页眉 2027',
    '结尾',
  ].join('\n');
  const cleaned = cleanMarkdown(body);
  expect(cleaned.removedBlocks).toHaveLength(2);

  const [first, second] = cleaned.removedBlocks;
  expect(first?.outputOffset).toBe(0);
  const afterSecond = restoreBlockToBody(cleaned.body, second!);
  const afterFirst = restoreBlockToBody(afterSecond, first!);
  expect(afterFirst.split('\n')[0]).toBe('页眉 2026');
  expect(afterFirst).toContain('页眉 2027\n结尾');
  expect(afterFirst).toContain('第一段第一行第一段第二行');
});
