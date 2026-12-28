import { expect, test } from 'vitest';
import type { PdfPageInput, PdfTextItem } from './pdf-layout';
import { buildPdfMarkdown } from './pdf-layout';
import { lineColumnsTable, normalizeTableCellText, type PdfTableLine } from './pdf-table';

function line(text: string, x: number, y: number, size = 9.5): PdfTableLine {
  const right = x + [...text].length * size * 0.5;
  return { text, x, y, right, size };
}

function charItems(text: string, x: number, y: number, size = 9.5): PdfTextItem[] {
  return [...text].map((char, index) => ({
    text: char,
    x: x + index * size * 0.5,
    y,
    width: size * 0.5,
    height: size,
    link: null,
  }));
}

function page(pageNumber: number, items: PdfTextItem[]): PdfPageInput {
  return { pageNumber, layout: { items, rules: [], links: [], images: 0 } };
}

test('逐字排版空格规范化只去掉紧邻 CJK/中文标点的空白', () => {
  expect(normalizeTableCellText('安 装 闭  里 的 包')).toBe('安装闭里的包');
  expect(normalizeTableCellText('MCP 服 务 器')).toBe('MCP服务器');
  expect(normalizeTableCellText('curl https://api.deepseek.com/models')).toBe(
    'curl https://api.deepseek.com/models',
  );
});

test('列对齐重建合并单元格内折行，并让日期在连字符处原样衔接', () => {
  const lines = [
    line('数', 50, 760),
    line('值', 150, 760),
    line('口径', 250, 760),
    line('安装闭', 50, 742),
    line('包里的', 50, 725),
    line('目录', 50, 708),
    line('195个', 150, 742),
    line('184个来自', 250, 742),
    line('仓库', 250, 725),
    line('仓库建库', 50, 675),
    line('时间', 50, 657),
    line('2026-08-', 150, 675),
    line('13T12:35Z', 150, 658),
    line('创建时间字段', 250, 675),
  ];

  const blocks = lineColumnsTable(lines);

  expect(blocks).toHaveLength(1);
  expect(blocks[0]?.grid).toEqual([
    ['数', '值', '口径'],
    ['安装闭包里的目录', '195个', '184个来自仓库'],
    ['仓库建库时间', '2026-08-13T12:35Z', '创建时间字段'],
  ]);
  expect(blocks[0]?.columns).toBe(3);
});

test('跨页续行只有其他列内容时独立成表行，不与下一记录错拼', () => {
  const lines = [
    line('数', 50, 760),
    line('值', 150, 760),
    line('取法', 250, 760),
    line('说明', 350, 760),
    line('13T12:35Z', 250, 742),
    line('发布', 250, 725),
    line('仓库建库', 50, 700),
    line('时间', 50, 683),
    line('2026-08-', 150, 700),
    line('13T12:35Z', 150, 683),
    line('创建时间', 250, 700),
    line('说明文字', 350, 700),
  ];

  const blocks = lineColumnsTable(lines);

  expect(blocks).toHaveLength(1);
  expect(blocks[0]?.grid).toEqual([
    ['数', '值', '取法', '说明'],
    ['', '', '13T12:35Z发布', ''],
    ['仓库建库时间', '2026-08-13T12:35Z', '创建时间', '说明文字'],
  ]);
});

test('紧密折行的多行表头按列合并，不与数据行混排', () => {
  const lines = [
    line('界面上', 150, 755, 8.5),
    line('英文', 50, 748, 8.5),
    line('一句人话', 250, 748, 8.5),
    line('的中文', 150, 740, 8.5),
    line('Harness', 50, 710),
    line('—', 150, 710),
    line('套在模型外面那层壳', 250, 710),
    line('Cordis', 50, 680),
    line('—', 150, 680),
    line('底座框架', 250, 680),
    line('plugin', 50, 650),
    line('插件', 150, 650),
    line('可装可拔的零件', 250, 650),
  ];

  const blocks = lineColumnsTable(lines);

  expect(blocks).toHaveLength(1);
  expect(blocks[0]?.grid[0]).toEqual(['英文', '界面上的中文', '一句人话']);
  expect(blocks[0]?.grid).toHaveLength(4);
});

test('键值说明表的长说明列不被平均行长门槛拒绝', () => {
  const lines = [
    line('真能力', 50, 560),
    line('是什么，谁会想要', 160, 560),
    line('子代理provider', 50, 530),
    line(
      '把一个回合外包给隔壁的Claude Code或Codex。代价是接Claude那条要连带下载整套Anthropic的SDK',
      160,
      530,
    ),
    line('hooks桥', 50, 500),
    line(
      '让你在Claude Code或Codex里写的钩子配置在这边继续生效，但两边工具名的大小写不一样',
      160,
      500,
    ),
    line('ACP', 50, 470),
    line('让外部程序通过标准协议驱动它，官方自述是自动化专用，编辑器要的能力不提供', 160, 470),
  ];

  const blocks = lineColumnsTable(lines);

  expect(blocks).toHaveLength(1);
  expect(blocks[0]?.grid).toHaveLength(4);
  expect(blocks[0]?.grid[0]).toEqual(['真能力', '是什么，谁会想要']);
});

test('多列长句正文不误判为表格', () => {
  const lines = [
    line('Left column prose line one', 50, 760, 12),
    line('Right column prose line one', 300, 760, 12),
    line('Left column prose line two', 50, 736, 12),
    line('Right column prose line two', 300, 736, 12),
    line('Left column prose line three', 50, 712, 12),
    line('Right column prose line three', 300, 712, 12),
  ];

  expect(lineColumnsTable(lines)).toEqual([]);
});

test('逐字文本项经页面排版后重建为 GFM 表格，正文留在表外', () => {
  const items = [
    ...charItems('数', 50, 760),
    ...charItems('值', 150, 760),
    ...charItems('口径', 250, 760),
    ...charItems('安装闭', 50, 742),
    ...charItems('包里的', 50, 725),
    ...charItems('目录', 50, 708),
    ...charItems('195个', 150, 742),
    ...charItems('184个来自', 250, 742),
    ...charItems('仓库', 250, 725),
    ...charItems('仓库建库', 50, 675),
    ...charItems('时间', 50, 657),
    ...charItems('2026-08-', 150, 675),
    ...charItems('13T12:35Z', 150, 658),
    ...charItems('创建时间字段', 250, 675),
    ...charItems('表格后正文', 50, 600),
    ...charItems('表格前正文', 50, 790, 10.5),
  ];

  const result = buildPdfMarkdown([page(1, items)]);

  expect(result.markdown).toContain(
    '| 数 | 值 | 口径 |\n| --- | --- | --- |\n| 安装闭包里的目录 | 195个 | 184个来自仓库 |\n| 仓库建库时间 | 2026-08-13T12:35Z | 创建时间字段 |',
  );
  expect(result.markdown).toContain('表格后正文');
  expect(result.markdown).toContain('表格前正文');
  expect(result.markdown.indexOf('表格前正文')).toBeLessThan(result.markdown.indexOf('| 数 |'));
  expect(result.markdown.indexOf('创建时间字段')).toBeLessThan(
    result.markdown.indexOf('表格后正文'),
  );
  expect(result.source).toMatchObject({ tables: 1, tableRows: 2, tableCells: 9 });
  expect(result.warnings.some((warning) => warning.includes('按列对齐重建'))).toBe(true);
  expect(result.limitations.some((limitation) => limitation.metric === 'tableCells')).toBe(true);
});
