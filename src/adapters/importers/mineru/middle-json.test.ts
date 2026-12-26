import { expect, test } from 'vitest';
import {
  blocksFromMiddleJson,
  hasUnstructuredTable,
  imageBlockCount,
  tableShape,
} from './middle-json';

const RAW = {
  pdf_info: [
    {
      page_idx: 0,
      para_blocks: [
        {
          type: 'title',
          bbox: [0, 0, 200, 40],
          level: 2,
          lines: [{ spans: [{ content: '第一章' }] }],
        },
        {
          type: 'text',
          bbox: [0, 50, 200, 80],
          lines: [{ spans: [{ content: '正文' }, { content: '续写' }] }],
        },
        {
          type: 'table',
          bbox: [0, 100, 300, 200],
          html: '<table><tr><th colspan="2">头</th></tr><tr><td>a</td><td>b</td></tr></table>',
        },
        { type: 'image', bbox: [0, 210, 100, 300] },
        {
          type: 'interline_equation',
          bbox: [0, 310, 100, 330],
          lines: [{ spans: [{ content: 'E=mc^2' }] }],
        },
      ],
      discarded_blocks: [
        { type: 'header', bbox: [0, 0, 600, 20], lines: [{ spans: [{ content: '页眉' }] }] },
        { type: 'page_number', bbox: [0, 800, 600, 820], lines: [{ spans: [{ content: '1' }] }] },
        { type: 'unknown_block', bbox: [0, 0, 1, 1] },
      ],
    },
    { page_idx: 1, para_blocks: [{ type: 'text', content: '第二页' }] },
  ],
};

test('Middle JSON 按页号映射块，标题带层级，页码归页脚', () => {
  const blocks = blocksFromMiddleJson(RAW);

  expect(blocks).toHaveLength(9);
  expect(blocks[0]).toMatchObject({ page: 1, type: 'heading', level: 2, text: '第一章' });
  expect(blocks[1]).toMatchObject({ page: 1, type: 'text', text: '正文续写' });
  expect(blocks[3]).toMatchObject({ page: 1, type: 'image' });
  expect(blocks[4]).toMatchObject({ page: 1, type: 'formula', text: 'E=mc^2' });
  expect(blocks[5]).toMatchObject({ page: 1, type: 'header', text: '页眉' });
  expect(blocks[6]).toMatchObject({ page: 1, type: 'footer', text: '1' });
  expect(blocks[7]).toMatchObject({ page: 1, type: 'unknown', unknownType: 'unknown_block' });
  expect(blocks[8]).toMatchObject({ page: 2, text: '第二页' });
});

test('表格结构按 colspan 展开、首行为表头，文本退回 HTML 去标签', () => {
  const blocks = blocksFromMiddleJson(RAW);
  const table = blocks.find((block) => block.type === 'table');

  expect(table?.table).toEqual({ rows: 1, cells: 4 });
  expect(table?.text).toBe('头ab');
});

test('docvortex 2.0 形态：pages/blocks、content 数组与归一化 bbox', () => {
  const blocks = blocksFromMiddleJson({
    schema: 'docvortex.middle',
    schema_version: '2.0',
    pages: [
      {
        page_idx: 0,
        blocks: [
          {
            type: 'doc_title',
            bbox: [0.1, 0.06, 0.7, 0.15],
            content: [{ type: 'text', content: '总标题' }],
          },
          {
            type: 'paragraph_title',
            level: 2,
            bbox: [0.1, 0.16, 0.2, 0.2],
            content: [{ type: 'text', content: '小节' }],
          },
          {
            type: 'text',
            bbox: [0.1, 0.21, 0.9, 0.3],
            content: [
              { type: 'text', content: '正文' },
              { type: 'text', content: '续写' },
            ],
          },
          {
            type: 'table',
            bbox: [0.1, 0.4, 0.9, 0.6],
            content: [
              {
                type: 'table_body',
                content:
                  '<table><tbody><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></tbody></table>',
              },
            ],
          },
          { type: 'image', bbox: [0.1, 0.7, 0.5, 0.8] },
          {
            type: 'header',
            bbox: [0.1, 0.01, 0.9, 0.03],
            content: [{ type: 'text', content: '页眉' }],
          },
        ],
      },
    ],
  });

  expect(blocks.map((block) => block.type)).toEqual([
    'heading',
    'heading',
    'text',
    'table',
    'image',
    'header',
  ]);
  expect(blocks[0]).toMatchObject({ page: 1, text: '总标题', level: 1 });
  expect(blocks[1]).toMatchObject({ text: '小节', level: 2 });
  expect(blocks[2]).toMatchObject({ text: '正文续写' });
  expect(blocks[3]?.table).toEqual({ rows: 1, cells: 4 });
  expect(blocks[3]?.text).toBe('abcd');
  expect(blocks[4]).toMatchObject({ page: 1, type: 'image' });
});

test('表格没有 HTML 时结构不可测，不记 0', () => {
  const blocks = blocksFromMiddleJson({
    pdf_info: [{ page_idx: 0, para_blocks: [{ type: 'table', bbox: [0, 0, 10, 10] }] }],
  });

  expect(blocks).toHaveLength(1);
  expect(blocks[0]).not.toHaveProperty('table');
  expect(hasUnstructuredTable(blocks)).toBe(true);
});

test('认不出的块不猜测结构：归为 unknown 并记录原始类型，不静默丢', () => {
  const blocks = blocksFromMiddleJson({
    pdf_info: [
      {
        page_idx: 0,
        para_blocks: [
          { type: 'mystery', lines: [{ spans: [{ content: '未知但有字' }] }] },
          { type: 'mystery2' },
          { lines: [{ spans: [{ content: '无类型有字' }] }] },
        ],
      },
    ],
  });

  expect(blocks).toEqual([
    { page: 1, bbox: [0, 0, 0, 0], type: 'unknown', unknownType: 'mystery', text: '未知但有字' },
    { page: 1, bbox: [0, 0, 0, 0], type: 'unknown', unknownType: 'mystery2' },
    { page: 1, bbox: [0, 0, 0, 0], type: 'unknown', unknownType: '未标注', text: '无类型有字' },
  ]);
});

test('新上游块类型映射：图注/表注/公式/流程图/脚注', () => {
  const blocks = blocksFromMiddleJson({
    pages: [
      {
        page_idx: 0,
        blocks: [
          { type: 'figure_caption', content: [{ content: '图 1' }] },
          { type: 'table_caption', content: [{ content: '表 1' }] },
          { type: 'display_equation', content: [{ content: 'E=mc^2' }] },
          { type: 'flowchart', bbox: [0, 0, 1, 1] },
          { type: 'footnote_definition', content: [{ content: '注 1' }] },
          { type: 'algorithm', content: [{ content: '步骤' }] },
        ],
      },
    ],
  });
  expect(blocks.map((block) => [block.type, block.text ?? ''])).toEqual([
    ['text', '图 1'],
    ['text', '表 1'],
    ['formula', 'E=mc^2'],
    ['image', ''],
    ['text', '注 1'],
    ['text', '步骤'],
  ]);
});

test('tableShape 与计数辅助函数同口径', () => {
  expect(tableShape('<table><tr><td>1</td></tr></table>')).toEqual({ rows: 0, cells: 1 });
  expect(tableShape('没有表格')).toBeNull();

  const blocks = blocksFromMiddleJson(RAW);
  expect(imageBlockCount(blocks)).toBe(1);

  // 非对象根与非对象块直接忽略，不抛错也不产生空块。
  expect(blocksFromMiddleJson(null)).toEqual([]);
  expect(
    blocksFromMiddleJson({ pages: [null, { page_idx: 0, blocks: [null, 'not-a-block', {}] }] }),
  ).toEqual([]);

  // 旧形态 lines[].content / 新形态 content[] 的混合项：坏项跳过，好项保留。
  const mixed = blocksFromMiddleJson({
    pdf_info: [
      {
        page_idx: 0,
        para_blocks: [
          { type: 'text', lines: [null, { content: '行内容' }] },
          { type: 'text', content: [null, { content: '项内容' }] },
        ],
      },
    ],
  });
  expect(mixed.map((block) => block.text)).toEqual(['行内容', '项内容']);
});
