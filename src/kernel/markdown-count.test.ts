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

test('强调只在成对时拆：snake_case、MAX_SIZE 按字面计字符', () => {
  const cases: [string, string][] = [
    ['_强调_', '强调'],
    ['**粗体**', '粗体'],
    ['__粗体__', '粗体'],
    ['~~删掉~~', '删掉'],
    ['snake_case MAX_SIZE', 'snake_case MAX_SIZE'],
    ['a_b_c', 'a_b_c'],
    ['\\_转义\\_', '_转义_'],
  ];

  for (const [source, visible] of cases) {
    const counts = countMarkdown(`${source}\n`);
    expect(counts.chars, source).toBe(countText(visible));
  }
});

test('表格按块计表格、数据行与单元格：表头不计行，单元格按管道切分', () => {
  const counts = countMarkdown(
    '| 类型 | 频率 |\n| --- | --- |\n| 全量 | 每周 |\n| 增量 | 每日 |\n',
  );

  expect(counts).toMatchObject({ tables: 1, tableRows: 2, tableCells: 6 });
  expect(counts.chars).toBe(
    ['类型', '频率', '全量', '每周', '增量', '每日'].reduce(
      (total, cell) => total + countText(cell),
      0,
    ),
  );
});

test('单元格里的转义管道不额外切格', () => {
  const counts = countMarkdown('| 语法 | 说明 |\n| --- | --- |\n| a \\| b | 管道 |\n');

  expect(counts).toMatchObject({ tables: 1, tableRows: 1, tableCells: 4 });
});

test('转换失败保留的 HTML 表格同样计入表格、行与单元格', () => {
  const html =
    '<table><tr><th colspan="2">类型</th></tr><tr><td>全量</td><td>每周</td></tr></table>\n';
  const counts = countMarkdown(html);

  expect(counts).toMatchObject({ tables: 1, tableRows: 1, tableCells: 4 });
  expect(counts.chars).toBe(countText('类型全量每周'));
});

test('围栏里的 <table> 是代码，不计入结构', () => {
  const counts = countMarkdown('```html\n<table><tr><td>x</td></tr></table>\n```\n');

  expect(counts).toMatchObject({ tables: 0, tableRows: 0, tableCells: 0 });
  expect(counts.chars).toBe(countText('<table><tr><td>x</td></tr></table>'));
});

test('空链接文字按原样计字符，空单元格、非法 colspan、空链接与未知实体都有兜底', () => {
  const counts = countMarkdown(
    '[](https://example.com/empty)\n\n' +
      '<table><tr><td colspan="0">&unknown;</td></tr>' +
      '<tr><td><a href="">无地址</a><a href="https://example.com/b"> </a>' +
      '<a href="https://example.com/c">有效</a></td><td></td></tr></table>\n',
  );

  expect(counts.links).toBe(1);
  expect(counts.tables).toBe(1);
  expect(counts.tableCells).toBe(3);
  expect(counts.chars).toBe(countText('[](https://example.com/empty)&unknown;无地址有效'));

  expect(countMarkdown('| |\n| - |\n')).toMatchObject({ tables: 1, tableCells: 1 });
});

test('未闭合的围栏、缺少结束标签的表格区域与没有分隔行的管道段落按正文处理', () => {
  const fence = countMarkdown('```\n未闭合');
  expect(fence.chars).toBe(countText('未闭合'));

  const unclosedTable = countMarkdown('<table><tr><td>孤立</td></tr>');
  expect(unclosedTable).toMatchObject({ tables: 1, tableRows: 0, tableCells: 1 });
  expect(unclosedTable.chars).toBeGreaterThan(0);

  const pipeParagraph = countMarkdown('| 甲 |\n| 乙 |\n');
  expect(pipeParagraph).toMatchObject({ tables: 0, tableCells: 0 });
  expect(pipeParagraph.chars).toBe(countText('甲乙'));
});
