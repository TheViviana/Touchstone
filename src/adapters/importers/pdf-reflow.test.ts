import { expect, test } from 'vitest';
import type { ReflowLine } from './pdf-reflow';
import { createReflowState, reflowPageLines } from './pdf-reflow';

function line(text: string, y: number, overrides: Partial<ReflowLine> = {}): ReflowLine {
  const width = overrides.right ?? 300;
  return {
    text,
    markdown: text,
    level: null,
    x: 72,
    y,
    right: 72 + width,
    size: 12,
    ...overrides,
  };
}

test('排满的正文行按段落合并：中文不补空格，短行结束段落', () => {
  const lines = [
    line('这是一段中文正文，第一行排满后应', 700, { right: 228 }),
    line('与第二行合并成同一段。', 682, { right: 160 }),
    line('这是下一段，上一行很短所以分段。', 664, { right: 180 }),
    line('后续短行独立成段。', 646, { right: 120 }),
  ];
  const markdown = reflowPageLines(lines, createReflowState());

  expect(markdown).toContain(
    '这是一段中文正文，第一行排满后应与第二行合并成同一段。\n\n这是下一段',
  );
  // 第一行是短行（未排到列右边界 228），第二行不能并进同一段。
  expect(markdown).toContain('这是下一段，上一行很短所以分段。\n\n后续短行独立成段。');
});

test('英文行尾连字符接小写词时去掉连字符，其余英文行补空格', () => {
  const lines = [
    line('The backup runs week-', 700, { right: 240 }),
    line('ly and keeps a full copy.', 682, { right: 240 }),
    line('Incremental copies only', 640, { right: 240 }),
    line('store changed files.', 622, { right: 240 }),
  ];
  const markdown = reflowPageLines(lines, createReflowState());

  expect(markdown).toContain('The backup runs weekly and keeps a full copy.');
  expect(markdown).toContain('Incremental copies only store changed files.');
});

test('标题独立成块，目录按列表归一且连续目录项不插空行', () => {
  const state = createReflowState();
  const lines = [
    line('目录', 760, { level: 1, markdown: '# 目录', right: 140 }),
    line('第一章 备份概述 ........ 1', 730, { right: 360 }),
    line('第二章 恢复演练 ……… 12', 712, { right: 360 }),
    line('附录 A 术语表', 694, { right: 200 }),
    line('这是正文段落，目录模式在这里结束。', 660, { right: 360 }),
  ];
  const markdown = reflowPageLines(lines, state);

  expect(markdown).toContain('# 目录');
  expect(markdown).toContain('- 第一章 备份概述 · 1\n- 第二章 恢复演练 · 12\n- 附录 A 术语表');
  expect(markdown).toContain('\n\n这是正文段落，目录模式在这里结束。');
  expect(state.inToc).toBe(false);
});

test('列表项归一项目符号，续行并回同一项，连续列表项紧凑输出', () => {
  const lines = [
    line('• 全量备份每周执行一次，', 700, { right: 260 }),
    line('并保留三十天。', 682, { right: 120 }),
    line('• 增量备份每日执行。', 664, { right: 260 }),
    line('1、检查磁盘空间', 640, { right: 260 }),
  ];
  const markdown = reflowPageLines(lines, createReflowState());

  expect(markdown).toContain('- 全量备份每周执行一次，并保留三十天。\n- 增量备份每日执行。');
  expect(markdown).toContain('1. 检查磁盘空间');
});

test('页码与正文分开，不并入段落也不触发合并', () => {
  const lines = [
    line('正文第一行内容足够长并排满到右边', 700, { right: 300 }),
    line('12', 680, { x: 190, right: 20 }),
    line('正文第二行继续出现但不该和页码合并', 660, { right: 300 }),
  ];
  const markdown = reflowPageLines(lines, createReflowState());

  expect(markdown).toContain(
    '正文第一行内容足够长并排满到右边\n\n12\n\n正文第二行继续出现但不该和页码合并',
  );
});

test('首行缩进开启新段落，多列版式左栏先于右栏', () => {
  const lines = [
    line('右栏第一行内容排满到右侧', 700, { x: 340, right: 300 }),
    line('右栏第二行接着续写。', 682, { x: 340, right: 180 }),
    line('左栏第一行内容排满到右侧', 700, { x: 72, right: 220 }),
    line('左栏第二行接着续写', 682, { x: 72, right: 220 }),
    line('左栏缩进的新段落。', 664, { x: 96, right: 220 }),
  ];
  const markdown = reflowPageLines(lines, createReflowState());

  expect(markdown.indexOf('左栏第二行')).toBeLessThan(markdown.indexOf('右栏第一行'));
  expect(markdown).toContain('左栏第一行内容排满到右侧左栏第二行接着续写\n\n左栏缩进的新段落。');
  expect(markdown).toContain('右栏第一行内容排满到右侧右栏第二行接着续写。');
});

test('表格块与正文按位置排序并保留 Markdown 表格', () => {
  const lines: ReflowLine[] = [
    line('正文在表格下方。', 640, { right: 200 }),
    {
      ...line('', 700),
      table: '| 类型 | 频率 |\n| --- | --- |\n| 全量 | 每周 |',
    },
  ];
  const markdown = reflowPageLines(lines, createReflowState());

  expect(markdown.indexOf('| 类型 | 频率 |')).toBeLessThan(markdown.indexOf('正文在表格下方。'));
});

test('行距过大或 x 跳列时不续行', () => {
  const lines = [
    line('第一段第一行排满到右边缘', 700, { right: 300 }),
    line('第一段第二行跨了大段空白后出现', 640, { right: 300 }),
    line('另一栏内容排满到右边缘', 700, { x: 360, right: 300 }),
  ];
  const markdown = reflowPageLines(lines, createReflowState());

  expect(markdown).not.toContain('第一段第一行排满到右边缘第一段第二行');
  expect(markdown).not.toContain('第一段第二行跨了大段空白后出现另一栏内容');
  expect(markdown).toContain('第一段第一行排满到右边缘');
  expect(markdown).toContain('第一段第二行跨了大段空白后出现');
});
