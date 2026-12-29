import { expect, test } from 'vitest';
import type { PdfTextItem } from './pdf-layout';
import {
  applyTableLinks,
  buildTableFragments,
  isTableContinuation,
  mergeContinuedTable,
  tableMarkdown,
  type PdfTableBlock,
} from './pdf-table-block';

function item(
  text: string,
  x: number,
  y: number,
  size = 9.5,
  link: string | null = null,
): PdfTextItem {
  return { text, x, y, width: text.length * size * 0.5, height: size, link };
}

test('物理行按列间空白切片段，空输入返回空片段', () => {
  expect(buildTableFragments([])).toEqual([]);
  const fragments = buildTableFragments([
    { text: '换搜索抓取', x: 50, y: 470, width: 50, height: 9.5 },
    { text: '把自带', x: 160, y: 470, width: 30, height: 9.5 },
    { text: '搜索换掉', x: 190, y: 470, width: 40, height: 9.5 },
  ]);
  expect(fragments.map((fragment) => fragment.text)).toEqual(['换搜索抓取', '把自带搜索换掉']);
});

test('表内链接按行合并同目标文本，未匹配到网格的链接返回计数', () => {
  const block: PdfTableBlock = {
    bbox: { x1: 40, y1: 700, x2: 300, y2: 780 },
    grid: [
      ['官网', '说明'],
      ['官网说明', '普通'],
    ],
    columns: 2,
    confidence: 'columns',
  };
  const items = [
    item('官', 50, 740, 10, 'https://a.example'),
    item('网', 60, 740, 10, 'https://a.example'),
    item('普通', 150, 740, 10),
    item('说明', 200, 740, 10, 'https://a.example'),
    item('丢失', 50, 720, 10, 'https://b.example'),
    item('界外', 500, 720, 10, 'https://c.example'),
  ];

  expect(applyTableLinks(block, items)).toBe(1);
  expect(block.links).toEqual([
    { label: '官网', target: 'https://a.example' },
    { label: '说明', target: 'https://a.example' },
  ]);
  expect(applyTableLinks(block, [item('', 50, 740, 10, 'https://d.example')])).toBe(0);
});

test('续表判定要求列数与表头一致，列数不同或空网格不合并', () => {
  const header = (grid: string[][], columns = grid[0]?.length ?? 0): PdfTableBlock => ({
    bbox: { x1: 0, y1: 0, x2: 100, y2: 100 },
    grid,
    columns,
    confidence: 'columns',
  });

  expect(isTableContinuation(header([['甲', '乙']]), header([['甲', '乙']]))).toBe(true);
  expect(isTableContinuation(header([['甲', '乙']]), header([['甲', '丙']]))).toBe(false);
  expect(isTableContinuation(header([['甲', '乙']]), header([['甲', '乙']], 3))).toBe(false);
  expect(isTableContinuation(header([]), header([]))).toBe(false);
});

test('续表去掉重复表头、并回页首部分行并平移合并单元格与链接', () => {
  const previous: PdfTableBlock = {
    bbox: { x1: 0, y1: 0, x2: 100, y2: 100 },
    grid: [
      ['甲', '乙'],
      ['上一行', '说明'],
    ],
    columns: 2,
    confidence: 'columns',
    spans: [{ row: 0, col: 0, span: 2 }],
    links: [{ label: '说明', target: 'https://a.example' }],
  };
  const next: PdfTableBlock = {
    bbox: { x1: 0, y1: 0, x2: 100, y2: 100 },
    grid: [
      ['甲', '乙'],
      ['', '续写'],
      ['', ''],
      ['新行', '内容'],
    ],
    columns: 2,
    confidence: 'columns',
    spans: [{ row: 3, col: 0, span: 2 }],
    links: [{ label: '内容', target: 'https://b.example' }],
  };

  mergeContinuedTable(previous, next);

  expect(previous.grid).toEqual([
    ['甲', '乙'],
    ['上一行', '说明续写'],
    ['', ''],
    ['新行', '内容'],
  ]);
  expect(previous.spans).toEqual([
    { row: 0, col: 0, span: 2 },
    { row: 3, col: 0, span: 2 },
  ]);
  expect(previous.links).toEqual([
    { label: '说明', target: 'https://a.example' },
    { label: '内容', target: 'https://b.example' },
  ]);
});

test('仅有表头的上一页遇到页首部分行不越界写回，空行直接结束合并', () => {
  const previous: PdfTableBlock = {
    bbox: { x1: 0, y1: 0, x2: 100, y2: 100 },
    grid: [['甲', '乙']],
    columns: 2,
    confidence: 'columns',
  };
  const next: PdfTableBlock = {
    bbox: { x1: 0, y1: 0, x2: 100, y2: 100 },
    grid: [
      ['甲', '乙'],
      ['', '续写'],
      ['新行', ''],
    ],
    columns: 2,
    confidence: 'columns',
    spans: [{ row: 2, col: 0, span: 2 }],
  };

  mergeContinuedTable(previous, next);

  expect(previous.grid).toEqual([
    ['甲', '乙'],
    ['新行', ''],
  ]);
  expect(previous.spans).toEqual([{ row: 1, col: 0, span: 2 }]);
});

test('GFM 单元格转义竖线，HTML 表格转义字符并编码链接目标', () => {
  const gfm = tableMarkdown({
    bbox: { x1: 0, y1: 0, x2: 100, y2: 100 },
    grid: [
      ['名称', '值'],
      ['甲|乙', '1'],
    ],
    columns: 2,
    confidence: 'columns',
  });
  expect(gfm).toContain('| 甲\\|乙 | 1 |');

  const tie = tableMarkdown({
    bbox: { x1: 0, y1: 0, x2: 100, y2: 100 },
    grid: [
      ['链接', '值'],
      ['abc', '1'],
    ],
    columns: 2,
    confidence: 'columns',
    links: [
      { label: 'ab', target: 'https://short.example' },
      { label: 'abc', target: 'https://long.example' },
    ],
  });
  expect(tie).toContain('[abc](https://long.example)');

  const html = tableMarkdown({
    bbox: { x1: 0, y1: 0, x2: 100, y2: 100 },
    grid: [
      ['A & "B"', 'x'],
      ['1', '2'],
    ],
    columns: 3,
    confidence: 'columns',
    spans: [{ row: 0, col: 0, span: 2 }],
    links: [
      { label: 'A', target: 'https://e.example/a (b)' },
      { label: '', target: 'https://empty.example' },
    ],
  });
  expect(html).toContain(
    '<th colspan="2"><a href="https://e.example/a%20%28b%29">A</a> &amp; &quot;B&quot;</th>',
  );
  expect(html).toContain('<th></th>');
});

test('续表并回时连字符直接衔接、空左格直接取续写', () => {
  const block = (grid: string[][]): PdfTableBlock => ({
    bbox: { x1: 0, y1: 0, x2: 100, y2: 100 },
    grid,
    columns: 2,
    confidence: 'columns',
  });
  const hyphen = block([
    ['甲', '乙'],
    ['x', '2026-'],
  ]);
  mergeContinuedTable(
    hyphen,
    block([
      ['甲', '乙'],
      ['', '08'],
      ['y', '年'],
    ]),
  );
  expect(hyphen.grid).toEqual([
    ['甲', '乙'],
    ['x', '2026-08'],
    ['y', '年'],
  ]);

  const emptyLeft = block([
    ['甲', '乙'],
    ['x', ''],
  ]);
  mergeContinuedTable(
    emptyLeft,
    block([
      ['甲', '乙'],
      ['', '续写'],
    ]),
  );
  expect(emptyLeft.grid).toEqual([
    ['甲', '乙'],
    ['x', '续写'],
  ]);
});
