import { expect, test } from 'vitest';
import type { OcrLine } from '@ports';
import {
  embedPageImages,
  layoutImagePages,
  LOW_CONFIDENCE_THRESHOLD,
  VIRTUAL_PAGE_WIDTH,
} from './image-layout';

function line(text: string, bbox: [number, number, number, number], confidence = 0.95): OcrLine {
  return { text, confidence, bbox };
}

test('单栏：标题启发式 + 段落重排 + 页锚点与源计数', () => {
  const result = layoutImagePages([
    {
      pageNumber: 1,
      width: 1200,
      height: 1600,
      lines: [
        line('备份策略', [0.1, 0.06, 0.35, 0.11]),
        line('每周执行一次全量备份，保留三份历史副本。', [0.1, 0.2, 0.7, 0.23]),
        line('每天执行增量备份，只记录发生变化的文件。', [0.1, 0.24, 0.7, 0.27]),
      ],
    },
  ]);

  expect(result.title).toBe('备份策略');
  expect(result.markdown).toMatch(/^<!-- page: 1 -->\n# 备份策略\n/);
  expect(result.markdown).toContain('每周执行一次全量备份');
  expect(result.source.headings).toBe(1);
  expect(result.source.images).toBe(1);
  expect(result.lineCount).toBe(3);
  expect(VIRTUAL_PAGE_WIDTH).toBe(600);
});

test('两级标题按行高降序映射 h1/h2', () => {
  const result = layoutImagePages([
    {
      pageNumber: 1,
      width: 1000,
      height: 1400,
      lines: [
        line('主标题', [0.1, 0.03, 0.5, 0.09]),
        line('副标题', [0.1, 0.12, 0.5, 0.165]),
        line('正文第一行内容。', [0.1, 0.25, 0.7, 0.28]),
        line('正文第二行内容。', [0.1, 0.29, 0.7, 0.32]),
        line('正文第三行内容。', [0.1, 0.33, 0.7, 0.36]),
      ],
    },
  ]);
  expect(result.title).toBe('主标题');
  expect(result.markdown).toContain('# 主标题');
  expect(result.markdown).toContain('## 副标题');
  expect(result.source.headings).toBe(2);
});

test('双栏：同一基线的左右栏切段，不拼成一行', () => {
  const result = layoutImagePages([
    {
      pageNumber: 1,
      width: 1200,
      height: 1600,
      lines: [
        line('左栏第一行', [0.05, 0.2, 0.42, 0.23]),
        line('右栏第一行', [0.55, 0.2, 0.92, 0.23]),
      ],
    },
  ]);
  expect(result.markdown).toContain('左栏第一行');
  expect(result.markdown).toContain('右栏第一行');
  expect(result.markdown).not.toContain('左栏第一行 右栏第一行');
});

test('低置信度统计与样本上限、平均置信度', () => {
  const lines: OcrLine[] = [
    line('清晰一行', [0.1, 0.1, 0.8, 0.14], 0.9),
    line('模糊一', [0.1, 0.2, 0.8, 0.24], 0.4),
    line('模糊二', [0.1, 0.3, 0.8, 0.34], 0.5),
    line('模糊三', [0.1, 0.4, 0.8, 0.44], 0.2),
    line('模糊四', [0.1, 0.5, 0.8, 0.54], 0.3),
    line('模糊五', [0.1, 0.6, 0.8, 0.64], 0.1),
    line('模糊六', [0.1, 0.7, 0.8, 0.74], 0.5),
  ];
  const result = layoutImagePages([{ pageNumber: 1, width: 1000, height: 1400, lines }]);
  expect(result.lowConfidenceCount).toBe(6);
  expect(result.lowConfidenceSamples).toEqual(['模糊一', '模糊二', '模糊三', '模糊四', '模糊五']);
  expect(result.meanConfidence).toBeCloseTo((0.9 + 0.4 + 0.5 + 0.2 + 0.3 + 0.1 + 0.5) / 7);
  expect(LOW_CONFIDENCE_THRESHOLD).toBe(0.6);
});

test('空结果与纯页码/重复页眉页脚被剔除', () => {
  const empty = layoutImagePages([{ pageNumber: 1, width: 800, height: 600, lines: [] }]);
  expect(empty.lineCount).toBe(0);
  expect(empty.title).toBeUndefined();
  expect(empty.meanConfidence).toBe(0);
  expect(empty.markdown).toBe('<!-- page: 1 -->');

  const result = layoutImagePages([
    {
      pageNumber: 1,
      width: 1000,
      height: 1400,
      lines: [
        line('年度报告', [0.1, 0.03, 0.3, 0.06]),
        line('第一页正文', [0.1, 0.2, 0.8, 0.24]),
        line('12', [0.45, 0.95, 0.55, 0.98]),
      ],
    },
    {
      pageNumber: 2,
      width: 1000,
      height: 1400,
      lines: [
        line('年度报告', [0.1, 0.03, 0.3, 0.06]),
        line('第二页正文', [0.1, 0.2, 0.8, 0.24]),
        line('第 2 页', [0.4, 0.95, 0.6, 0.98]),
      ],
    },
  ]);
  expect(result.markdown).not.toContain('年度报告');
  expect(result.markdown).not.toContain('12');
  expect(result.markdown).not.toContain('第 2 页');
  expect(result.markdown).toContain('第一页正文');
  expect(result.markdown).toContain('第二页正文');
  expect(result.markdown).toContain('<!-- page: 2 -->');
});

test('正文中的 Markdown 特殊字符被转义，标题判定保守', () => {
  const result = layoutImagePages([
    {
      pageNumber: 1,
      width: 1000,
      height: 1400,
      lines: [
        line('# 不是标题', [0.1, 0.05, 0.5, 0.1]),
        line('*星号* 与 [链接](x)', [0.1, 0.3, 0.7, 0.34]),
        line(
          '一行很长很长很长很长很长很长很长很长很长很长很长很长很长很长很长很长的句子。',
          [0.1, 0.5, 0.95, 0.56],
        ),
      ],
    },
  ]);
  expect(result.title).toBeUndefined();
  expect(result.markdown).toContain('\\# 不是标题');
  expect(result.markdown).toContain('\\*星号\\* 与 \\[链接\\](x)');
  expect(result.source.headings).toBe(0);
});

test('embedPageImages 在页锚点后插入整页原图，缺失资产保留锚点', () => {
  const markdown = '<!-- page: 1 -->\n\n# 标题\n\n正文\n\n<!-- page: 2 -->\n\n第二页';
  const embedded = embedPageImages(markdown, [{ name: 'page-1.png' }]);
  expect(embedded).toContain('<!-- page: 1 -->\n\n![第 1 页原图](page-1.png)\n\n# 标题');
  expect(embedded).toContain('<!-- page: 2 -->\n\n第二页');
  expect(embedPageImages(markdown, [])).toBe(markdown);
});

test('无效宽高回落到默认虚拟页面高度', () => {
  const result = layoutImagePages([
    {
      pageNumber: 1,
      width: 0,
      height: 0,
      lines: [line('正文', [0.1, 0.1, 0.8, 0.15])],
    },
  ]);
  expect(result.lineCount).toBe(1);
  expect(result.markdown).toContain('正文');
});
