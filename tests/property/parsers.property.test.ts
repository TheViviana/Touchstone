import { expect, test } from 'vitest';
import { parseHTML } from 'linkedom';
import { parseMarkdownDocument, planTranslateParagraphs, splitLongTranslateText } from '@kernel';
import { buildPdfMarkdown } from '../../src/adapters/importers/pdf-layout';
import type { PdfPageInput } from '../../src/adapters/importers/pdf-layout';
import {
  convertTable,
  inlineMarkdown,
  tableToMarkdown,
} from '../../src/adapters/importers/html-table';
import type { ConvertIssues } from '../../src/adapters/importers/html-table';

/**
 * 解析器性质 / 模糊测试：固定种子生成病态输入，断言「永不抛错 + 输出结构不变量」。
 * 不是找具体 bug 的回归用例，而是防解析器在异形输入上崩溃的底线。
 */

function createRandom(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T,
  };
}

const TOKENS = [
  '#',
  '## ',
  '```',
  '$$',
  '$$E=mc^2$$',
  ' ',
  '  ',
  '\t',
  '\n',
  '\n\n',
  '|',
  '---',
  '- ',
  '[[双链]]',
  '#标签',
  '中文正文',
  'English text',
  '。',
  '!',
  '$x$',
  '`code`',
  '<b>粗</b>',
  '> quote',
  'https://example.com/a?b=1',
] as const;

function randomText(random: ReturnType<typeof createRandom>, tokens: number): string {
  return Array.from({ length: random.int(0, tokens) }, () => random.pick(TOKENS)).join('');
}

test('planTranslateParagraphs：任意输入不抛错、段落序号与行号范围始终合法且结果确定', () => {
  const random = createRandom(20261224);
  for (let round = 0; round < 300; round += 1) {
    const text = randomText(random, 40);
    const first = planTranslateParagraphs(text);
    const second = planTranslateParagraphs(text);
    expect(second).toEqual(first);
    const lineCount = text === '' ? 0 : text.replace(/\r\n/g, '\n').split('\n').length;
    first.forEach((paragraph, index) => {
      expect(paragraph.index).toBe(index);
      expect(paragraph.text.trim()).not.toBe('');
      expect(paragraph.startLine).toBeGreaterThanOrEqual(1);
      expect(paragraph.endLine).toBeGreaterThanOrEqual(paragraph.startLine);
      expect(paragraph.endLine).toBeLessThanOrEqual(Math.max(lineCount, 1));
    });
    const translatable = first.filter((paragraph) => paragraph.translatable);
    for (const paragraph of translatable) {
      expect(paragraph.text.startsWith('```')).toBe(false);
      expect(paragraph.text.startsWith('~~~')).toBe(false);
      expect(paragraph.text === '$$').toBe(false);
      // 单行 `$$...$$` 公式整行不送翻译。
      if (paragraph.startLine === paragraph.endLine) {
        const isSingleLineMath =
          paragraph.text.length > 4 &&
          paragraph.text.startsWith('$$') &&
          paragraph.text.endsWith('$$');
        expect(isSingleLineMath).toBe(false);
      }
    }
  }
});

test('splitLongTranslateText：分块不丢字、不超上限、不产生空块', () => {
  const random = createRandom(42);
  for (let round = 0; round < 200; round += 1) {
    const text = randomText(random, 120);
    const maxChars = random.int(200, 320);
    const chunks = splitLongTranslateText(text, maxChars);
    expect(splitLongTranslateText(text, maxChars)).toEqual(chunks);
    const strip = (value: string) => value.replace(/\s+/g, '');
    expect(chunks.map(strip).join('')).toBe(strip(text));
    for (const chunk of chunks) {
      expect(chunk.length).toBeGreaterThan(0);
      expect(chunk.length).toBeLessThanOrEqual(maxChars);
      expect(chunk).toBe(chunk.trim());
    }
  }
});

test('parseMarkdownDocument：异形 Markdown 不抛错且恢复结构确定', () => {
  const random = createRandom(7);
  for (let round = 0; round < 120; round += 1) {
    const source = randomText(random, 60);
    const doc = parseMarkdownDocument(source);
    expect(Array.isArray(doc.outline)).toBe(true);
    expect(Array.isArray(doc.wikiLinks)).toBe(true);
    expect(Array.isArray(doc.tags)).toBe(true);
    const again = parseMarkdownDocument(source);
    expect(again.outline.length).toBe(doc.outline.length);
    expect(again.tags).toEqual(doc.tags);
    expect(again.wikiLinks.length).toBe(doc.wikiLinks.length);
  }
});

test('buildPdfMarkdown：随机版式（文本项 / 规则线 / 链接注释）不抛错且不产出 NaN/undefined', () => {
  const random = createRandom(99);
  for (let round = 0; round < 80; round += 1) {
    const pages: PdfPageInput[] = Array.from({ length: random.int(0, 2) }, (_, pageIndex) => {
      const items = Array.from({ length: random.int(0, 6) }, () => ({
        text: random.pick(['标题', '正文一行', '1.2.3', '', '   ', 'https://example.com']),
        x: random.int(0, 500),
        y: random.int(0, 800),
        width: random.int(0, 200),
        height: random.int(4, 24),
        link: random.next() > 0.8 ? 'https://example.com' : null,
      }));
      return {
        pageNumber: pageIndex + 1,
        layout: {
          items,
          rules: Array.from({ length: random.int(0, 3) }, () => ({
            x1: random.int(0, 500),
            y1: random.int(0, 800),
            x2: random.int(0, 500),
            y2: random.int(0, 800),
          })),
          links: Array.from({ length: random.int(0, 2) }, () => ({
            url: 'https://example.com',
            x: random.int(0, 400),
            y: random.int(0, 700),
            width: random.int(0, 100),
            height: random.int(4, 20),
          })),
          images: random.int(0, 2),
        },
      };
    });
    const result = buildPdfMarkdown(pages);
    expect(result.markdown).not.toContain('NaN');
    expect(result.markdown).not.toContain('undefined');
    expect(Array.isArray(result.warnings)).toBe(true);
  }
});

test('HTML 表格转换：随机行列 / 合并单元格 / 空表不抛错且输出行数受控', () => {
  const random = createRandom(1234);
  const cellTexts = ['A', '中文', '<b>粗</b>', 'a|b', '', '[链接](https://example.com)', '  '];
  for (let round = 0; round < 120; round += 1) {
    const rows = Array.from({ length: random.int(1, 4) }, () => {
      return `<tr>${Array.from({ length: random.int(1, 3) }, () => {
        const tag = random.pick(['td', 'th'] as const);
        const attrs =
          random.next() > 0.85 ? ' colspan="2"' : random.next() > 0.9 ? ' rowspan="2"' : '';
        return `<${tag}${attrs}>${random.pick(cellTexts)}</${tag}>`;
      })}</tr>`;
    }).join('');
    const { document: doc } = parseHTML(`<html><body><table>${rows}</table></body></html>`);
    const table = doc.querySelector('table');
    expect(table).not.toBeNull();
    if (!table) continue;
    const issues: ConvertIssues = { warnings: [], limitations: [] };
    const markdown = tableToMarkdown(table, issues);
    expect(typeof markdown).toBe('string');
    const lines = markdown.split('\n').filter((line) => line.trim() !== '');
    if (lines.length > 0) {
      for (const line of lines) expect(line.startsWith('|')).toBe(true);
      expect(convertTable(table, issues)).toBe(markdown);
    }
    expect(typeof inlineMarkdown(table)).toBe('string');
  }
});
