import { expect, test } from 'vitest';
import { parseMarkdown } from './parse';

test('表格保留行列与单元格内容', () => {
  const blocks = parseMarkdown(
    '| 方案 | 成本 | 说明 |\n| --- | ---: | :--- |\n| 全量 | 高 | 每周一次 |\n| 增量 | 低 | 每日一次 |',
  );
  expect(blocks).toHaveLength(1);
  expect(blocks[0]).toEqual({
    type: 'table',
    header: ['方案', '成本', '说明'],
    rows: [
      ['全量', '高', '每周一次'],
      ['增量', '低', '每日一次'],
    ],
  });
});

test('转义竖线不被拆成新列', () => {
  const blocks = parseMarkdown('| 表达式 | 含义 |\n| --- | --- |\n| a \\| b | 或 |');
  expect(blocks[0]).toMatchObject({
    type: 'table',
    rows: [['a | b', '或']],
  });
});

test('代码块内的竖线不会被当作表格', () => {
  const blocks = parseMarkdown('```ts\nconst a = b | c;\n```');
  expect(blocks).toEqual([{ type: 'code', language: 'ts', text: 'const a = b | c;' }]);
});

test('混合内容按块解析，标题与列表不丢', () => {
  const blocks = parseMarkdown('# 标题\n\n- 一\n- 二\n\n> 引用\n\n段落');
  expect(blocks.map((block) => block.type)).toEqual(['heading', 'list', 'quote', 'paragraph']);
});
