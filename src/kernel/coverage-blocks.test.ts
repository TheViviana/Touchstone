import { expect, test } from 'vitest';
import type { CoverageBlock } from './coverage-blocks';
import {
  auditBlocks,
  countBlockTypes,
  countBlocks,
  removedBlocksFrom,
  unknownBlockTypes,
} from './coverage-blocks';

function block(over: Partial<CoverageBlock> = {}): CoverageBlock {
  return { page: 1, bbox: [0, 0, 100, 20], type: 'text', ...over };
}

test('块统计：标题、表格行列、图片与页眉页脚字符都算源侧', () => {
  const counts = countBlocks([
    block({ type: 'header', text: '期刊页眉' }),
    block({ type: 'heading', level: 1, text: '标题' }),
    block({ type: 'text', text: '正文 abc' }),
    block({ type: 'table', text: 'A1B1', table: { rows: 2, cells: 4 } }),
    block({ type: 'image' }),
    block({ type: 'footer', text: '第 1 页' }),
  ]);

  expect(counts).toMatchObject({
    chars: 4 + 2 + 5 + 4 + 3,
    headings: 1,
    tables: 1,
    tableRows: 2,
    tableCells: 4,
    images: 1,
    // 引擎不给链接，源侧不假装测得 0。
    links: 0,
    footnotes: 0,
  });
});

test('块与 Markdown 一致时不写缺口，源计数仍来自块', () => {
  const markdown = '# 标题\n\n正文\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n';
  const audit = auditBlocks(markdown, [
    block({ type: 'heading', level: 1, text: '标题' }),
    block({ type: 'text', text: '正文' }),
    block({ type: 'table', text: 'AB12', table: { rows: 1, cells: 4 } }),
  ]);

  expect(audit.warnings).toEqual([]);
  expect(audit.limitations).toEqual([]);
  expect(audit.source).toMatchObject({ headings: 1, tables: 1, tableRows: 1, tableCells: 4 });
});

test('块与 Markdown 不一致时同时写 warnings 与 limitations', () => {
  const audit = auditBlocks('# 标题\n', [
    block({ type: 'heading', level: 1, text: '标题' }),
    block({ type: 'table', text: '内容', table: { rows: 3, cells: 6 } }),
  ]);

  expect(audit.warnings.length).toBeGreaterThanOrEqual(2);
  expect(audit.warnings.join('\n')).toContain('表格');
  expect(audit.limitations.map((item) => item.metric)).toEqual(
    expect.arrayContaining(['tables', 'tableRows', 'tableCells', 'chars']),
  );
});

test('页眉页脚进删除块：带页号与坐标，空文本也要能定位', () => {
  const removed = removedBlocksFrom(
    [
      block({ type: 'header', text: '期刊页眉', page: 2, bbox: [10, 10, 200, 30] }),
      block({ type: 'footer', text: '', page: 2 }),
      block({ type: 'text', text: '正文' }),
    ],
    '页眉页脚不进入正文（引擎块）',
  );

  expect(removed).toHaveLength(2);
  expect(removed[0]).toMatchObject({
    kind: 'header',
    text: '期刊页眉',
    page: 2,
    bbox: [10, 10, 200, 30],
    confirmed: false,
  });
  expect(removed[1]).toMatchObject({ kind: 'footer', text: '（页脚区域）' });
  expect(removed.some((item) => 'sourceOffset' in item)).toBe(false);
});

test('按块类型计数与未知类型告警：未知块不静默丢', () => {
  const blocks: CoverageBlock[] = [
    { type: 'heading', page: 1, bbox: [0, 0, 1, 1], text: '#', level: 1 },
    { type: 'text', page: 1, bbox: [0, 0, 1, 1], text: '正文' },
    { type: 'unknown', unknownType: 'mystery', page: 1, bbox: [0, 0, 1, 1], text: '未知但保留' },
    { type: 'unknown', unknownType: 'mystery', page: 2, bbox: [0, 0, 1, 1], text: '第二块' },
    { type: 'unknown', page: 2, bbox: [0, 0, 1, 1] },
  ];
  expect(countBlockTypes(blocks)).toEqual({ heading: 1, text: 1, unknown: 3 });
  expect(unknownBlockTypes(blocks)).toEqual([
    { type: 'mystery', count: 2 },
    { type: '未标注', count: 1 },
  ]);
  const audit = auditBlocks('正文未知但保留第二块', blocks);
  expect(audit.blockTypes).toEqual({ heading: 1, text: 1, unknown: 3 });
  expect(audit.warnings.some((w) => w.includes('未知类型') && w.includes('mystery×2'))).toBe(true);
  expect(audit.source.chars).toBeGreaterThan(0);
});
