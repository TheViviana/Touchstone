import { expect, test } from 'vitest';
import type { PdfPageInput, PdfTextItem } from './pdf-layout';
import { buildPdfMarkdown } from './pdf-layout';
import { multiColumnLayout } from './pdf-layout-grid';

function item(
  text: string,
  x: number,
  y: number,
  size = 12,
  link: string | null = null,
): PdfTextItem {
  return { text, x, y, width: text.length * size * 0.5, height: size, link };
}

function page(
  pageNumber: number,
  items: PdfTextItem[],
  extra: Partial<PdfPageInput['layout']> = {},
): PdfPageInput {
  return { pageNumber, layout: { items, rules: [], links: [], images: 0, ...extra } };
}

test('标题按字号聚类映射 h1–h3，不再"每页一行标题"', () => {
  const result = buildPdfMarkdown([
    page(1, [
      item('Document Title', 72, 720, 24),
      item('Section Heading', 72, 690, 18),
      item('Third Level', 72, 668, 14),
      item('Body text with enough characters to count.', 72, 640, 12),
    ]),
  ]);

  expect(result.markdown).toContain('# Document Title');
  expect(result.markdown).toContain('## Section Heading');
  expect(result.markdown).toContain('### Third Level');
  expect(result.source.headings).toBe(3);
  expect(result.title).toBe('Document Title');
});

test('规则线证据优先：有内部横竖线时按规则线重建 GFM 表格', () => {
  const items = [
    item('类型', 80, 700),
    item('频率', 200, 700),
    item('全量', 80, 670),
    item('每周', 200, 670),
  ];
  const rules = [
    { x1: 72, y1: 710, x2: 300, y2: 710 },
    { x1: 72, y1: 685, x2: 300, y2: 685 },
    { x1: 72, y1: 655, x2: 300, y2: 655 },
    { x1: 72, y1: 655, x2: 72, y2: 710 },
    { x1: 140, y1: 655, x2: 140, y2: 710 },
    { x1: 300, y1: 655, x2: 300, y2: 710 },
  ];

  const result = buildPdfMarkdown([page(1, items, { rules })]);

  expect(result.markdown).toContain('| 类型 | 频率 |');
  expect(result.markdown).toContain('| 全量 | 每周 |');
  expect(result.source).toMatchObject({ tables: 1, tableRows: 1, tableCells: 4 });
});

test('规则线只构成整页边框时回退列对齐，仍能重建三行两列', () => {
  const items = [
    item('类型', 80, 700),
    item('频率', 200, 700),
    item('全量', 80, 680),
    item('每周', 200, 680),
    item('增量', 80, 660),
    item('每日', 200, 660),
  ];
  const rules = [
    { x1: 72, y1: 710, x2: 300, y2: 710 },
    { x1: 72, y1: 650, x2: 300, y2: 650 },
    { x1: 72, y1: 650, x2: 72, y2: 710 },
    { x1: 300, y1: 650, x2: 300, y2: 710 },
  ];

  const result = buildPdfMarkdown([page(1, items, { rules })]);

  expect(result.markdown).toContain('| 类型 | 频率 |');
  expect(result.source).toMatchObject({ tables: 1, tableRows: 2, tableCells: 6 });
  expect(result.limitations.some((limitation) => limitation.metric === 'tableCells')).toBe(false);
});

test('无规则线且页面是多列长文本时，表格指标记 unreachable', () => {
  const result = buildPdfMarkdown([
    page(1, [
      item('Left column line one is prose.', 72, 700),
      item('Left column line two is prose.', 72, 680),
      item('Left column line three is prose.', 72, 660),
      item('Right column line one is prose.', 340, 700),
      item('Right column line two is prose.', 340, 680),
      item('Right column line three is prose.', 340, 660),
    ]),
  ]);

  expect(result.source.tables).toBe(0);
  expect(result.unmeasured).toContainEqual({ metric: 'tables', reason: 'unreachable' });
  expect(result.warnings.join('\n')).toContain('多列文本');
  // 多列按栏读：左栏三行先于右栏。
  expect(result.markdown.indexOf('Left column line three')).toBeLessThan(
    result.markdown.indexOf('Right column line one'),
  );
});

test('内嵌图片只计数不抽取，按笔记登记 unreachable 并给出页号', () => {
  const result = buildPdfMarkdown([
    page(1, [item('Body text with enough characters to count.', 72, 700)], { images: 2 }),
  ]);

  expect(result.source.images).toBe(2);
  expect(result.unmeasured).toContainEqual({ metric: 'images', reason: 'unreachable' });
  expect(result.warnings.join('\n')).toContain('第 1 页');
  expect(result.markdown).not.toContain('![');
});

test('链接按命中文本项落成行内链接，字符数不因 URL 变化', () => {
  const linked = item('Restore manual', 72, 700, 12, 'https://example.com/restore');
  const result = buildPdfMarkdown([page(1, [linked])]);

  expect(result.markdown).toContain('[Restore manual](https://example.com/restore)');
  expect(result.source.links).toBe(1);
});

test('逐字拆分的链接文字合并成一条链接，源侧只计一次', () => {
  const url = 'https://example.com/author';
  const glyphs = ['B', '站', '：', '花', '叔'].map((text, index) =>
    item(text, 72 + index * 12, 700, 12, url),
  );
  const result = buildPdfMarkdown([page(1, glyphs)]);

  expect(result.markdown).toContain('[B站：花叔](https://example.com/author)');
  expect(result.source.links).toBe(1);
});

test('整页边框没有内部横竖线时不算表格', () => {
  const items = [
    item('第一段正文内容足够长，不构成多列。', 72, 700),
    item('第二段正文内容足够长，不构成多列。', 72, 680),
    item('第三段正文内容足够长，不构成多列。', 72, 660),
  ];
  const rules = [
    { x1: 60, y1: 720, x2: 540, y2: 720 },
    { x1: 60, y1: 640, x2: 540, y2: 640 },
    { x1: 60, y1: 640, x2: 60, y2: 720 },
    { x1: 540, y1: 640, x2: 540, y2: 720 },
  ];

  const result = buildPdfMarkdown([page(1, items, { rules })]);

  expect(result.source.tables).toBe(0);
  expect(result.markdown).not.toContain('| --- |');
});

test('逐字排版的长行不会被列对齐误判为表格', () => {
  const rows = [700, 680, 660, 640].map((y) =>
    Array.from({ length: 15 }, (_, index) => item('字', 72 + index * 10, y)),
  );
  const result = buildPdfMarkdown([page(1, rows.flat())]);

  expect(result.source.tables).toBe(0);
  expect(result.markdown).not.toContain('| --- |');
  expect(result.unmeasured).toContainEqual({ metric: 'tables', reason: 'unreachable' });
});

test('无文本层页记警告并跳过，不产出空页块', () => {
  const result = buildPdfMarkdown(
    [page(2, [item('Only page with text long enough to count.', 72, 700)])],
    { emptyPages: [1] },
  );

  expect(result.markdown).toContain('<!-- page: 2 -->');
  expect(result.markdown).not.toContain('<!-- page: 1 -->');
  expect(result.warnings).toEqual(['1 页无文本层，已跳过']);
});

function mono(text: string, x: number, y: number, size = 9): PdfTextItem {
  return {
    text,
    x,
    y,
    width: text.length * size * 0.6,
    height: size,
    fontName: 'F1',
    fontFamily: 'monospace',
    link: null,
  };
}

test('PDF 代码块：连续等宽小字号行输出围栏代码块，保留缩进，不按列表符号处理', () => {
  const result = buildPdfMarkdown([
    page(1, [
      item(
        '正文第一段足够长，用来把基线字号稳定在十二号，这样代码行的小字号才会被当成独立代码块而不是标题。',
        72,
        720,
        12,
      ),
      item(
        '正文第二段同样足够长，保证十二号字在全文里占绝对多数字符，不会被代码行抢走基线。',
        72,
        700,
        12,
      ),
      mono('- id: skill', 54, 660),
      mono('name: @deepseek-ai/dsh-skill', 64.8, 646, 9),
      mono('- id: timer', 54, 632, 9),
      item(
        '代码之后的正文段落仍然保持正常重排，并且有足够多的字符来维持十二号基线不发生变化。',
        72,
        580,
        12,
      ),
    ]),
  ]);

  expect(result.markdown).toContain(
    '```\n- id: skill\n  name: @deepseek-ai/dsh-skill\n- id: timer\n```',
  );
  expect(result.markdown).toContain('代码之后的正文段落仍然保持正常重排');
  expect(result.markdown).not.toContain('- - id: skill');
});

function tableRow(y: number, cells: readonly [number, string, string?][]): PdfTextItem[] {
  return cells.flatMap(([x, text, link]) =>
    [...text].map((char, index) => ({
      text: char,
      x: x + index * 6,
      y,
      width: 6,
      height: 10,
      link: link ?? null,
    })),
  );
}

function tablePage(
  pageNumber: number,
  rows: readonly [number, readonly [number, string, string?][]][],
): PdfPageInput {
  return page(
    pageNumber,
    rows.flatMap(([y, cells]) => tableRow(y, cells)),
  );
}

test('相邻页重复表头且前一页表格贴页底、后一页贴页顶时合并为一张跨页续表，续行并回上一条记录', () => {
  const first = tablePage(1, [
    [
      700,
      [
        [50, '指标'],
        [150, '入口'],
        [250, '备注'],
      ],
    ],
    [
      680,
      [
        [50, '文档'],
        [150, '手册'],
        [250, '说明'],
      ],
    ],
    [
      660,
      [
        [50, '主页'],
        [150, '2026-08-'],
        [250, '说明'],
      ],
    ],
  ]);
  const second = tablePage(2, [
    [
      760,
      [
        [50, '指标'],
        [150, '入口'],
        [250, '备注'],
      ],
    ],
    [740, [[150, '13T12:35Z']]],
    [
      720,
      [
        [50, '仓库'],
        [150, '时间'],
        [250, '结尾'],
      ],
    ],
    [
      700,
      [
        [50, '发布'],
        [150, '日期'],
        [250, '说明'],
      ],
    ],
  ]);

  const result = buildPdfMarkdown([first, second]);
  expect(result.markdown.match(/\| 指标 \| 入口 \| 备注 \|/g)).toHaveLength(1);
  expect(result.markdown).toContain('| 主页 | 2026-08-13T12:35Z | 说明 |');
  expect(result.markdown).toContain('| 仓库 | 时间 | 结尾 |');
  expect(result.markdown).toContain('| 发布 | 日期 | 说明 |');
  expect(result.source).toMatchObject({ tables: 1, tableRows: 4, tableCells: 15 });
  expect(result.markdown).toContain('<!-- page: 2 -->');
});

test('表头相同但前一页表格下方还有正文时不合并，正文顺序不变', () => {
  const first = tablePage(1, [
    [
      700,
      [
        [50, '指标'],
        [150, '入口'],
        [250, '备注'],
      ],
    ],
    [
      680,
      [
        [50, '主页'],
        [150, '一'],
        [250, '说明'],
      ],
    ],
    [
      660,
      [
        [50, '文档'],
        [150, '二'],
        [250, '说明'],
      ],
    ],
  ]);
  first.layout.items.push(
    ...[...'然后是另一节正文。'].map((char, index) => ({
      text: char,
      x: 50 + index * 12,
      y: 60,
      width: 12,
      height: 12,
      link: null,
    })),
  );
  const second = tablePage(2, [
    [
      760,
      [
        [50, '指标'],
        [150, '入口'],
        [250, '备注'],
      ],
    ],
    [
      740,
      [
        [50, '新表'],
        [150, '三'],
        [250, '说明'],
      ],
    ],
    [
      720,
      [
        [50, '新表二'],
        [150, '四'],
        [250, '说明'],
      ],
    ],
  ]);

  const result = buildPdfMarkdown([first, second]);

  expect(result.markdown.match(/\| 指标 \| 入口 \| 备注 \|/g)).toHaveLength(2);
  expect(result.markdown.indexOf('然后是另一节正文')).toBeLessThan(
    result.markdown.indexOf('| 新表 |'),
  );
});

test('预检多栏判定：仅同一水平行有分离文本块且达到 3 行/20% 才判为多栏', () => {
  const singleColumn = page(1, [
    item('标题', 72, 720, 18),
    item('正文第一行内容较长一些', 72, 690),
    item('正文第二行内容较长一些', 90, 668),
    item('正文第三行内容较长一些', 72, 646),
    item('正文第四行内容较长一些', 72, 624),
    item('正文第五行内容较长一些', 72, 602),
  ]);
  expect(multiColumnLayout(singleColumn.layout)).toBe(false);
  expect(multiColumnLayout(page(1, [item('短', 72, 700)]).layout)).toBe(false);

  const twoColumns = page(1, [
    item('左栏第一行文字', 72, 700),
    item('右栏第一行文字', 320, 700),
    item('左栏第二行文字', 72, 680),
    item('右栏第二行文字', 320, 680),
    item('左栏第三行文字', 72, 660),
    item('右栏第三行文字', 320, 660),
    item('左栏第四行文字', 72, 640),
    item('右栏第四行文字', 320, 640),
  ]);
  expect(multiColumnLayout(twoColumns.layout)).toBe(true);
});
