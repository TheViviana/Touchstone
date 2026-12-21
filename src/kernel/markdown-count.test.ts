import { expect, test } from 'vitest';
import { countMarkdown, countText } from './markdown-count';

test('Setext 与 ATX 计同一份内容：标题数与字符数一致', () => {
  const setext =
    'Backup Notes\n============\n\n* Full backup: weekly\n* Incremental backup: daily\n\n~~~\ntar -czf backup.tgz /data\n~~~\n';
  const atx =
    '# Backup Notes\n\n- Full backup: weekly\n- Incremental backup: daily\n\n```\ntar -czf backup.tgz /data\n```\n';

  expect(countMarkdown(setext)).toEqual(countMarkdown(atx));
  expect(countMarkdown(setext)).toMatchObject({
    headings: 1,
    links: 0,
    images: 0,
    tables: 0,
    footnotes: 0,
  });
  expect(countMarkdown(setext).chars).toBe(
    countText('Backup Notes') +
      countText('Full backup: weekly') +
      countText('Incremental backup: daily') +
      countText('tar -czf backup.tgz /data'),
  );
});

test('围栏内的标题、竖线与列表符号按原文计字符，不解析语法', () => {
  const counts = countMarkdown('```js\n# not a heading\n| a | b |\n- not a list\n```\n');

  expect(counts.headings).toBe(0);
  expect(counts.tables).toBe(0);
  expect(counts.chars).toBe(
    countText('# not a heading') + countText('| a | b |') + countText('- not a list'),
  );
});

test('链接只计文字，图片只计数量，URL 与替代文本不占字符', () => {
  const counts = countMarkdown(
    '见 [手册](https://example.com/a) 与 ![示意图](attachments/x.png)\n',
  );

  expect(counts).toMatchObject({ links: 1, images: 1 });
  expect(counts.chars).toBe(countText('见 手册 与'));
});

test('表格按块计数，分隔行不占字符', () => {
  const counts = countMarkdown(
    '| 类型 | 频率 |\n| --- | --- |\n| 全量 | 每周 |\n| 增量 | 每日 |\n',
  );

  expect(counts.tables).toBe(1);
  expect(counts.chars).toBe(
    ['类型', '频率', '全量', '每周', '增量', '每日'].reduce(
      (total, cell) => total + countText(cell),
      0,
    ),
  );
});

test('脚注引用与页锚点注释计入结构，不占字符', () => {
  const counts = countMarkdown('正文[^1]\n\n<!-- page: 1 -->\n');

  expect(counts.footnotes).toBe(1);
  expect(counts.headings).toBe(0);
  expect(counts.chars).toBe(countText('正文'));
});

test('分隔线与强调符号不占字符', () => {
  const counts = countMarkdown('**粗体**\n\n---\n\n尾注\n');

  expect(counts.chars).toBe(countText('粗体') + countText('尾注'));
});
