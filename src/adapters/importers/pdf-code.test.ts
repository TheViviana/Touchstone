import { expect, test } from 'vitest';
import type { CodeLineInput, CodeTextItem } from './pdf-code';
import { detectCodeBlocks, fenceCodeBlock, isCodeLikeLine, locateCodeBlocks } from './pdf-code';

function monoItem(text: string, widthRatio = 0.6): CodeTextItem {
  const height = 9;
  return { text, x: 0, y: 0, width: text.length * height * widthRatio, height };
}

function codeLine(text: string, y: number, overrides: Partial<CodeLineInput> = {}): CodeLineInput {
  const size = overrides.size ?? 9;
  return {
    text,
    x: 54,
    y,
    right: 54 + text.length * size * 0.6,
    size,
    items: [monoItem(text)],
    ...overrides,
  };
}

test('等宽证据：行首 ASCII 且前进宽度 0.45～0.65 才算候选，CJK 行与普通比例行不算', () => {
  expect(isCodeLikeLine(codeLine('const value = 1;', 700))).toBe(true);
  expect(
    isCodeLikeLine(codeLine('const wide = 1;', 700, { items: [monoItem('const wide = 1;', 0.7)] })),
  ).toBe(false);
  expect(
    isCodeLikeLine(codeLine('const thin = 1;', 700, { items: [monoItem('const thin = 1;', 0.4)] })),
  ).toBe(false);
  const cjk = codeLine('第 一 章 正 文', 700, { items: [monoItem('第 一 章 正 文', 1)] });
  expect(isCodeLikeLine(cjk)).toBe(false);
  const numericProse = codeLine('114KB 的 启 动 器 ， 拉 起 一 棵', 700, {
    items: [
      monoItem('114KB', 0.6),
      ...Array.from('的启动器，拉起一棵', (char) => monoItem(char, 1)),
    ],
  });
  expect(isCodeLikeLine(numericProse)).toBe(false);
});

test('等宽证据：英文正文行字号不小于基线 95% 时不参与代码块，含代码标点的中文说明行可通过', () => {
  const lines = [codeLine('const a = 1;', 700), codeLine('const b = 2;', 686)];
  expect(detectCodeBlocks(lines, 12)).toHaveLength(1);
  expect(detectCodeBlocks(lines, 9)).toHaveLength(0);
  const mixed = codeLine("description: '统计一段文本中的汉字',", 700, {
    items: [
      monoItem("description: '"),
      ...Array.from('统计一段文本中的汉字', (char) => monoItem(char, 1)),
      monoItem("',"),
    ],
  });
  expect(isCodeLikeLine(mixed)).toBe(true);
});

test('连续 ≥2 行同栏同字号代码识别为一块，保留缩进与换行，单行不包装', () => {
  const lines = [
    codeLine('function demo() {', 700),
    codeLine('return 1;', 686, { x: 64.8 }),
    codeLine('}', 672),
  ];
  const blocks = detectCodeBlocks(lines, 10.5);
  expect(blocks).toHaveLength(1);
  expect(blocks[0]?.code).toBe('function demo() {\n  return 1;\n}');
  expect(blocks[0]?.left).toBe(54);
  expect(detectCodeBlocks([codeLine('single();', 700)], 10.5)).toEqual([]);
});

test('行距过大、字号不一致、缩进跳变或并排双栏都会断开代码块', () => {
  expect(detectCodeBlocks([codeLine('a();', 700), codeLine('b();', 660)], 10.5)).toEqual([]);
  expect(
    detectCodeBlocks([codeLine('a();', 700), codeLine('b();', 686, { size: 10 })], 10.5),
  ).toEqual([]);
  expect(
    detectCodeBlocks([codeLine('a();', 700), codeLine('b();', 686, { x: 120 })], 10.5),
  ).toEqual([]);
  const columns = detectCodeBlocks(
    [
      codeLine('left one', 700, { x: 54 }),
      codeLine('left two', 686, { x: 54 }),
      codeLine('right one', 700, { x: 300 }),
      codeLine('right two', 686, { x: 300 }),
    ],
    10.5,
  );
  expect(columns).toHaveLength(2);
  expect(columns.map((block) => block.code)).toEqual([
    'left one\nleft two',
    'right one\nright two',
  ]);
});

test('围栏长度随代码内反引号增长，locateCodeBlocks 只标记起始行输出、块内其余行跳过', () => {
  expect(fenceCodeBlock('const s = "```";')).toBe('````\nconst s = "```";\n````');
  const lines = [
    codeLine('ok();', 700),
    codeLine('alsoOk();', 686),
    codeLine('not code', 600, { size: 12 }),
  ];
  const located = locateCodeBlocks(lines, 10.5, () => true);
  expect(located.get(0)?.start).toBe(true);
  expect(located.get(1)?.start).toBe(false);
  expect(located.has(2)).toBe(false);
  const filtered = locateCodeBlocks(lines, 10.5, (line) => line.y > 650);
  expect(filtered.size).toBe(2);
});
