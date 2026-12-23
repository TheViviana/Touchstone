import { expect, test } from 'vitest';
import { diffText, plainLines } from './preview-diff';

test('Markdown 保留原始语法行，只丢掉 frontmatter 与空行', () => {
  const lines = plainLines(
    [
      '---',
      'title: 备份',
      '---',
      '# 总览',
      '',
      '* [x] 每周全量备份',
      '| --- | --- |',
      '见 [[恢复手册|手册]]。',
    ].join('\n'),
    'markdown',
  );

  expect(lines).toEqual([
    '# 总览',
    '* [x] 每周全量备份',
    '| --- | --- |',
    '见 [[恢复手册|手册]]。',
  ]);
});

test('HTML 按块级标签切行、剥离脚本样式并解码实体', () => {
  const lines = plainLines(
    '<h1>标题&nbsp;一</h1><script>alert(1)</script><p>正文<br>换行</p><style>.a{}</style><ul><li>条目</li></ul>',
    'html',
  );

  expect(lines).toEqual(['标题 一', '正文', '换行', '条目']);
});

test('内容一致时没有差异行', () => {
  const diff = diffText('# 标题\n\n正文\n', '# 标题\n\n正文\n', 'markdown');
  expect(diff).toMatchObject({ lines: [], additions: 0, removals: 0, truncated: false });
});

test('只保留变更行与上下文，并统计增删数量', () => {
  const before = ['第一段', '第二段', '第三段', '第四段', '第五段'].join('\n\n');
  const after = ['第一段', '第二段改过', '第三段', '第四段', '第五段'].join('\n\n');

  const diff = diffText(before, after, 'markdown');

  expect(diff.additions).toBe(1);
  expect(diff.removals).toBe(1);
  expect(diff.lines.map((line) => line.kind)).toEqual([
    'context',
    'remove',
    'add',
    'context',
    'context',
  ]);
  expect(diff.lines.map((line) => line.text)).toEqual([
    '第一段',
    '第二段',
    '第二段改过',
    '第三段',
    '第四段',
  ]);
});

test('相距较远的变更用省略标记分开', () => {
  const before = Array.from({ length: 12 }, (_, index) => `第 ${index} 段`).join('\n\n');
  const after = before.replace('第 0 段', '第 0 段改').replace('第 11 段', '第 11 段改');

  const diff = diffText(before, after, 'markdown');
  const gap = diff.lines.find((line) => line.kind === 'gap');

  expect(gap?.text).toBe('⋯');
  expect(diff.lines.filter((line) => line.kind === 'add')).toHaveLength(2);
});

test('超过单侧行数上限时标记 truncated', () => {
  const before = Array.from({ length: 650 }, (_, index) => `旧行 ${index}`).join('\n');
  const after = Array.from({ length: 650 }, (_, index) => `新行 ${index}`).join('\n');

  const diff = diffText(before, after, 'markdown');

  expect(diff.truncated).toBe(true);
  expect(diff.lines.length).toBeGreaterThan(0);
  expect(diff.lines.length).toBeLessThanOrEqual(240);
});

test('差异行超过展示上限时截断并标记', () => {
  const before = Array.from({ length: 300 }, (_, index) => `旧 ${index}`).join('\n');
  const after = Array.from({ length: 300 }, (_, index) => `新 ${index}`).join('\n');

  const diff = diffText(before, after, 'markdown');

  expect(diff.truncated).toBe(true);
  expect(diff.lines).toHaveLength(240);
});
