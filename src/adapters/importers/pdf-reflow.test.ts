import { expect, test } from 'vitest';
import { canContinueAcrossPages, detectPageDecorations, endsSentence } from './pdf-paragraph';
import type { ReflowLine } from './pdf-reflow';
import {
  compactClassificationText,
  createReflowState,
  reflowPageLines,
  reflowPages,
} from './pdf-reflow';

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

test('放宽右缘与跨页新合并路径保留行尾连字符，不丢非空白字符', () => {
  const samePage = reflowPages([
    {
      pageNumber: 1,
      lines: [
        line('curl https://registry.npmjs.org/@deepseek-', 700, { right: 352 }),
        line('ai/dsh 的命令。', 682, { right: 250 }),
        line('用来撑起栏目右边界的一行。', 640, { right: 400 }),
      ],
    },
  ]);
  expect(samePage).toContain('curl https://registry.npmjs.org/@deepseek-ai/dsh 的命令。');

  const crossPage = reflowPages([
    { pageNumber: 1, lines: [line('名字是 huashu-weread-', 100, { right: 400 })] },
    { pageNumber: 2, lines: [line('advisor 的目录。', 700, { right: 300 })] },
  ]);
  expect(crossPage).toContain('名字是 huashu-weread-<!-- page: 2 -->advisor 的目录。');
});

test('非对齐中文段落：右缘缺口 4 个字号且段内行距时合并，中文之间不补空格', () => {
  // 第三行撑起栏目右边界 400；栏目宽 328，15% 容差 49.2，缺口 48 在新容差内、旧容差 19.2 外。
  const lines = [
    line('这是一段非两端对齐的中文正文第一行', 700, { right: 352 }),
    line('接着下一行完成整段。', 682, { right: 250 }),
    line('用来撑起栏目右边界的一行。', 640, { right: 400 }),
  ];
  const markdown = reflowPages([{ pageNumber: 1, lines }]);

  expect(markdown).toContain('这是一段非两端对齐的中文正文第一行接着下一行完成整段。');
});

test('右缘缺口超过栏目宽度 15% 时仍分成两段', () => {
  // 缺口 55 > 328 × 15% = 49.2，保持独立段落。
  const lines = [
    line('这是一段非两端对齐的中文正文第一行', 700, { right: 345 }),
    line('接着下一行不应合并。', 682, { right: 250 }),
    line('用来撑起栏目右边界的一行。', 640, { right: 400 }),
  ];
  const markdown = reflowPages([{ pageNumber: 1, lines }]);

  expect(markdown).not.toContain('第一行接着下一行');
  expect(markdown).toContain('这是一段非两端对齐的中文正文第一行\n\n接着下一行不应合并。');
});

test('跨页段落：页末不以句末标点结尾且下一页首行左缘一致时合并，页标记放在拼接点', () => {
  const pages = [
    { pageNumber: 1, lines: [line('第一页最后一行停在句子中途', 100, { right: 400 })] },
    { pageNumber: 2, lines: [line('第二页首行把话说完。', 700, { right: 300 })] },
  ];
  const markdown = reflowPages(pages);

  expect(markdown).toContain('第一页最后一行停在句子中途<!-- page: 2 -->第二页首行把话说完。');
  expect(markdown).not.toContain('中途\n\n<!-- page: 2 -->');
});

test('跨页但下一页首行是标题时不合并，上一页末段保留在页标记之前', () => {
  const pages = [
    { pageNumber: 1, lines: [line('第一页最后一行停在句子中途', 100, { right: 400 })] },
    {
      pageNumber: 2,
      lines: [line('新标题', 700, { level: 1, markdown: '# 新标题', right: 200 })],
    },
  ];
  const markdown = reflowPages(pages);

  expect(markdown).not.toContain('中途<!-- page: 2 -->');
  expect(markdown).toContain('第一页最后一行停在句子中途\n\n<!-- page: 2 -->\n# 新标题');
});

test('逐字排版带空格的行尾句末标点仍视为段落结束，不跨页续接', () => {
  const pages = [
    {
      pageNumber: 1,
      lines: [line('上 一 页 已 经 说 完 了 。 」', 100, { right: 400 })],
    },
    {
      pageNumber: 2,
      lines: [line('下 一 页 是 新 段 落 。', 700, { right: 300 })],
    },
  ];
  const markdown = reflowPages(pages);

  expect(markdown).not.toContain('<!-- page: 2 -->下');
  expect(markdown).toContain(
    '上 一 页 已 经 说 完 了 。 」\n\n<!-- page: 2 -->\n下 一 页 是 新 段 落 。',
  );
});

test('跨页续接几何判定：字号、左边缘、首行缩进与页末排满任一项不满足即不续接', () => {
  const base = line('上一页末尾', 100, { right: 400 });
  const next = line('下一页开头', 700, { right: 300 });
  expect(canContinueAcrossPages(base, next, 400)).toBe(true);
  expect(canContinueAcrossPages(base, line('下一页', 700, { size: 18 }), 400)).toBe(false);
  expect(canContinueAcrossPages(base, line('下一页', 700, { x: 260 }), 400)).toBe(false);
  expect(canContinueAcrossPages(base, line('下一页', 700, { x: 90 }), 400)).toBe(false);
  expect(canContinueAcrossPages(line('上一页短行未完', 100, { right: 200 }), next, 400)).toBe(
    false,
  );
});

test('页眉页脚：三页顶部同一位置重复的行归为 other，不并入段落也不阻断跨页续接', () => {
  const pages = [1, 2, 3].map((pageNumber) => [
    line('技术书页眉', 750, { size: 9 }),
    line(
      pageNumber === 1 ? '第一页正文还没' : pageNumber === 2 ? '说完第二页继续' : '到第三页结束。',
      700,
      { right: 400 },
    ),
  ]);
  const decorations = detectPageDecorations(pages);
  expect(decorations.size).toBe(3);
  for (const page of pages) {
    for (const entry of page) {
      if (decorations.has(entry)) entry.pageDecoration = true;
    }
  }
  const markdown = reflowPages(pages.map((lines, index) => ({ pageNumber: index + 1, lines })));

  expect(markdown).toContain(
    '第一页正文还没<!-- page: 2 -->说完第二页继续<!-- page: 3 -->到第三页结束。',
  );
  const paragraphLine =
    markdown.split('\n').find((entry) => entry.includes('第一页正文还没')) ?? '';
  expect(paragraphLine).not.toContain('技术书页眉');
  expect(markdown).toContain('技术书页眉\n\n技术书页眉');
});

test('页眉页脚识别：数字归一后同位置跨 3 页才命中，长行、空行与不足 3 页均忽略', () => {
  const at = (text: string, y: number) => ({ text, y });
  const numbered = [[at('第 1 页', 20)], [at('第 2 页', 21)], [at('第 3 页', 19)]];
  expect(detectPageDecorations(numbered).size).toBe(3);
  expect(detectPageDecorations(numbered.slice(0, 2)).size).toBe(0);

  const shifted = [[at('页眉', 20)], [at('页眉', 20)], [at('页眉', 23)]];
  expect(detectPageDecorations(shifted).size).toBe(0);

  const long = '长'.repeat(61);
  expect(detectPageDecorations([[at(long, 20)], [at(long, 20)], [at(long, 20)]]).size).toBe(0);
  expect(detectPageDecorations([[at('   ', 20)], [at('   ', 20)], [at('   ', 20)]]).size).toBe(0);
});

test('紧凑文本分类：去字间空格识别页码、项目符号与编号列表，英文单词间空格保留', () => {
  expect(compactClassificationText('第 一 章 备 份 概 述')).toBe('第一章备份概述');
  expect(compactClassificationText('Table of Contents')).toBe('Table of Contents');
  const lines = [
    line('• 第 一 项 内 容', 700, { right: 260 }),
    line('1 、 第 二 项 内 容', 682, { right: 260 }),
    line('第 12 页', 650, { right: 120 }),
    line('正 文 第 一 行 排 满', 620, { right: 240 }),
    line('接 着 第 二 行 继 续 写 完 整 段 。', 602, { right: 240 }),
  ];
  const markdown = reflowPageLines(lines, createReflowState());

  expect(markdown).toContain('- 第 一 项 内 容');
  expect(markdown).toContain('1. 第 二 项 内 容');
  expect(markdown).toContain('第 12 页');
  expect(markdown).not.toContain('- 第 12 页');
  expect(markdown).toContain('正 文 第 一 行 排 满接 着 第 二 行 继 续 写 完 整 段 。');
});

test('跨页闭合判定：冒号与分号结尾视为未写完，句号/问号/叹号（可带后引号）才闭合', () => {
  expect(endsSentence('如下：')).toBe(false);
  expect(endsSentence('分为两项；')).toBe(false);
  expect(endsSentence('结束 。 」')).toBe(true);
  expect(endsSentence('What next?')).toBe(true);

  const colon = reflowPages([
    { pageNumber: 1, lines: [line('第一页最后停在冒号后面：', 700, { right: 300 })] },
    { pageNumber: 2, lines: [line('第二页把内容接着说完。', 700, { right: 300 })] },
  ]);
  expect(colon).toContain('第一页最后停在冒号后面：<!-- page: 2 -->第二页把内容接着说完。');

  const semicolon = reflowPages([
    { pageNumber: 1, lines: [line('第一页最后停在分号后面；', 700, { right: 300 })] },
    { pageNumber: 2, lines: [line('第二页继续补充完整。', 700, { right: 300 })] },
  ]);
  expect(semicolon).toContain('第一页最后停在分号后面；<!-- page: 2 -->第二页继续补充完整。');
});

test('代码块独立成块：不并入段落、不走目录/列表正则，也不参与跨页续接', () => {
  const state = createReflowState();
  const markdown = reflowPageLines(
    [
      line('上一段正文。', 720, { right: 300 }),
      line('', 700, { codeBlock: '```\n- id: skill\n  name: demo\n```' }),
      line('下一段正文结束。', 660, { right: 300 }),
    ],
    state,
  );
  expect(markdown).toContain(
    '上一段正文。\n\n```\n- id: skill\n  name: demo\n```\n\n下一段正文结束。',
  );
  expect(markdown).not.toContain('- - id: skill');

  const crossPage = reflowPages([
    {
      pageNumber: 1,
      lines: [
        line('代码之前的话还没', 700, { right: 300 }),
        line('', 660, { codeBlock: '```\nreturn 1;\n```' }),
      ],
    },
    { pageNumber: 2, lines: [line('代码之后的段落。', 700, { right: 300 })] },
  ]);
  expect(crossPage).toContain(
    '代码之前的话还没\n\n```\nreturn 1;\n```\n\n<!-- page: 2 -->\n代码之后的段落。',
  );
});

test('全宽正文与窄表格列混排不误判多栏，页末正文跨页续接', () => {
  const page1 = [
    line('表格第一列', 700, { x: 50, right: 80 }),
    line('表格第二列内容', 700, { x: 250, right: 120 }),
    line('表格第三列', 700, { x: 400, right: 90 }),
    line('表格第一列续行', 680, { x: 50, right: 80 }),
    line('表格第二列续行', 680, { x: 250, right: 120 }),
    line('上面这段全宽正文写到一半', 300, { x: 50, right: 480 }),
  ];
  const page2 = [line('下一页把句子写完。', 760, { x: 50, right: 200 })];
  const markdown = reflowPages([
    { pageNumber: 1, lines: page1 },
    { pageNumber: 2, lines: page2 },
  ]);

  // 保持 y 顺序（表格行优先），不会把全宽正文夹进第一列后把第二列甩到页末。
  expect(markdown.indexOf('表格第一列')).toBeLessThan(markdown.indexOf('表格第二列内容'));
  expect(markdown.indexOf('表格第二列内容')).toBeLessThan(
    markdown.indexOf('上面这段全宽正文写到一半'),
  );
  expect(markdown).toContain('上面这段全宽正文写到一半<!-- page: 2 -->下一页把句子写完。');
});

test('窄表格列不当作多列正文，页末冒号段落在下一页首行续接', () => {
  const page1: ReflowLine[] = [
    line('左栏说明文字排满整行宽度', 700, { right: 500 }),
    line('19步', 700, { x: 420, right: 470 }),
    line('右列第二行数值', 680, { x: 420, right: 470 }),
    line('正文继续排满到右边界', 680, { right: 500 }),
    line('连接后文：', 120, { right: 500 }),
  ];
  const page2 = [line('它现在可以续接。', 700, { right: 500 })];
  const markdown = reflowPages([
    { pageNumber: 1, lines: page1 },
    { pageNumber: 2, lines: page2 },
  ]);

  expect(markdown).toContain('连接后文：<!-- page: 2 -->它现在可以续接。');
});
