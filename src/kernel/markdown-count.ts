export interface CoverageCounts {
  chars: number;
  headings: number;
  links: number;
  images: number;
  tables: number;
  tableRows: number;
  tableCells: number;
  footnotes: number;
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const ATX = /^\s{0,3}#{1,6}\s+/;
const SETEXT = /^\s{0,3}(?:=+|-+)\s*$/;
const THEMATIC = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const LIST = /^\s*(?:[-*+]|\d{1,9}\.)\s+/;
const QUOTE = /^\s{0,3}>\s?/;
const TABLE_ROW = /^\s*\|/;

const COMMENT = /<!--[\s\S]*?-->/g;
const IMAGE = /!\[([^\]]*)\]\(([^)]*)\)/g;
const LINK = /\[([^\]]*)\]\(([^)]*)\)/g;
const FOOTNOTE = /\[\^[^\]]+\]/g;
const INLINE_CODE = /`([^`]*)`/g;
const ESCAPE = /\\([\\`*_{}[\]()#+\-.!|>~&])/g;
const PLACEHOLDER_RUN = /[\ue000-\ue3ff]/g;

/**
 * 强调只按对拆：`**粗**`、`__粗__`、`~~删~~`、`*斜*`、`_斜_`。
 * 单侧 `*`/`_`（`snake_case`、`MAX_SIZE`）不匹配，按字面计入字符。
 */
const EMPHASIS_RULES: readonly (readonly [RegExp, string])[] = [
  [/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '$1'],
  [/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?![\w])/g, '$1$2'],
  [/~~(?=\S)([\s\S]*?\S)~~/g, '$1'],
  [/(^|[^\w])\*(?=\S)([^*\n]*?\S)\*/g, '$1$2'],
  [/(^|[^\w])_(?=\S)([^_\n]*?\S)_(?![\w])/g, '$1$2'],
];

const HTML_TABLE_OPEN = /<table\b/gi;
const HTML_ROW = /<tr\b/gi;
const HTML_CELL = /<t[dh]\b([^>]*)>/gi;
const COLSPAN = /colspan\s*=\s*["']?(\d+)/i;
const HTML_ANCHOR = /<a\b[^>]*href\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
const HTML_IMAGE = /<img\b/gi;
const HTML_BR = /<br\s*\/?>/gi;
const HTML_TAG = /<[^>]+>/g;
const TABLE_TAG = /<table\b[^>]*>|<\/table\s*>/gi;
const ENTITIES: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
};

/** 可见字符数：去掉空白后的长度，跨格式（DOM 文本 / PDF 抽取文本 / Markdown）同一口径。 */
export function countText(text: string): number {
  return text.replace(/\s/g, '').length;
}

/** 转义符先按字面保护起来，避免 `\_` 被当成强调标记拆掉，最后原样还原。 */
function protectEscapes(text: string): { text: string; escaped: string[] } {
  const escaped: string[] = [];
  const protectedText = text.replace(ESCAPE, (_match, char: string) => {
    escaped.push(char);
    return String.fromCharCode(0xe000 + escaped.length - 1);
  });
  return { text: protectedText, escaped };
}

function restoreEscapes(text: string, escaped: string[]): string {
  if (escaped.length === 0) return text;
  return text.replace(PLACEHOLDER_RUN, (char) => escaped[char.charCodeAt(0) - 0xe000] ?? char);
}

function stripEmphasis(text: string): string {
  let result = text;
  for (const [pattern, replacement] of EMPHASIS_RULES) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

/**
 * 只数"看得见的内容"：链接 URL、图片替代文本、表格分隔行、页锚点注释都不占字符；
 * 强调标记只在成对时移除，落单的 `*`/`_` 按字面计。
 */
function cleanInline(line: string, counts: CoverageCounts): string {
  let text = line.replace(COMMENT, '');
  text = text.replace(IMAGE, () => {
    counts.images += 1;
    return '';
  });
  text = text.replace(LINK, (match: string, label: string) => {
    if (label.trim() === '') return match;
    counts.links += 1;
    return label;
  });
  text = text.replace(FOOTNOTE, () => {
    counts.footnotes += 1;
    return '';
  });
  text = text.replace(INLINE_CODE, (_match, code: string) => code);
  const guarded = protectEscapes(text);
  text = restoreEscapes(stripEmphasis(guarded.text), guarded.escaped);
  return text.replace(/\|/g, '');
}

/** 去掉引用块前缀（`> `），保留其余原文。 */
function stripQuote(line: string): string {
  let text = line;
  while (QUOTE.test(text)) text = text.replace(QUOTE, '');
  return text;
}

/** 去掉引用块、ATX 标题与列表前缀，只留可计字符的正文。 */
function withoutBlockPrefix(line: string): string {
  return stripQuote(line).replace(ATX, '').replace(LIST, '');
}

function isSetextText(line: string): boolean {
  return (
    line.trim() !== '' &&
    !ATX.test(line) &&
    !LIST.test(line) &&
    !THEMATIC.test(line) &&
    !TABLE_ROW.test(line)
  );
}

function isTableDivider(line: string): boolean {
  return /^[\s|:-]+$/.test(line) && line.includes('|') && line.includes('-');
}

/** 一行 GFM 表格的单元格数：按未转义的 `|` 切分，两端管道不额外计格。 */
function cellCount(line: string): number {
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  if (body.trim() === '') return 1;
  let count = 1;
  for (let index = 0; index < body.length; index += 1) {
    if (body[index] === '\\') {
      index += 1;
      continue;
    }
    if (body[index] === '|') count += 1;
  }
  return count;
}

function countTag(text: string, pattern: RegExp): number {
  return [...text.matchAll(pattern)].length;
}

function plainText(html: string): string {
  return html
    .replace(HTML_BR, ' ')
    .replace(HTML_TAG, '')
    .replace(/&[a-z#0-9]+;/gi, (entity) => ENTITIES[entity.toLowerCase()] ?? entity);
}

/** 最外层 `<table>` 区域：内层表格随外层的文本一起处理，不重复替换。 */
function outerTableRegions(text: string): { start: number; end: number }[] {
  const regions: { start: number; end: number }[] = [];
  const stack: number[] = [];
  for (const match of text.matchAll(TABLE_TAG)) {
    if (match[0][1] === '/') {
      const start = stack.pop();
      if (start !== undefined && stack.length === 0) {
        regions.push({ start, end: match.index! + match[0].length });
      }
      continue;
    }
    stack.push(match.index!);
  }
  return regions;
}

interface HtmlTableCounts {
  tables: number;
  tableRows: number;
  tableCells: number;
  links: number;
  images: number;
}

/**
 * 转换失败时正文里会保留原始 `<table>` HTML，这一段同样要计入结构与字符：
 * 每张表的第一行视为表头（与源侧"无 thead 时首行为表头"同口径）。
 */
function rewriteHtmlTables(text: string, counts: HtmlTableCounts): string {
  const tables = countTag(text, HTML_TABLE_OPEN);
  if (tables === 0) return text;

  counts.tables += tables;
  counts.tableRows += Math.max(0, countTag(text, HTML_ROW) - tables);
  for (const cell of text.matchAll(HTML_CELL)) {
    const colspan = Number(COLSPAN.exec(cell[1] ?? '')?.[1] ?? '1');
    counts.tableCells += Number.isFinite(colspan) && colspan > 0 ? colspan : 1;
  }
  for (const anchor of text.matchAll(HTML_ANCHOR)) {
    if ((anchor[1] ?? '').trim() !== '' && plainText(anchor[2] ?? '').trim() !== '') {
      counts.links += 1;
    }
  }
  counts.images += countTag(text, HTML_IMAGE);

  const regions = outerTableRegions(text);
  if (regions.length === 0) return text;
  let output = '';
  let cursor = 0;
  for (const region of regions) {
    output += text.slice(cursor, region.start);
    output += plainText(text.slice(region.start, region.end));
    cursor = region.end;
  }
  return output + text.slice(cursor);
}

interface Prepared {
  lines: string[];
  html: HtmlTableCounts;
}

/** 只在围栏外改写 HTML 表格：围栏里的 `<table>` 是代码，不是结构。 */
function prepareLines(text: string): Prepared {
  const html: HtmlTableCounts = { tables: 0, tableRows: 0, tableCells: 0, links: 0, images: 0 };
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const output: string[] = [];
  let buffer: string[] = [];
  let inFence = false;

  const flush = () => {
    if (buffer.length === 0) return;
    const rewritten = rewriteHtmlTables(buffer.join('\n'), html);
    output.push(...rewritten.split('\n'));
    buffer = [];
  };

  for (const line of lines) {
    if (FENCE.test(line)) {
      flush();
      inFence = !inFence;
      output.push(line);
      continue;
    }
    if (inFence) {
      output.push(line);
    } else {
      buffer.push(line);
    }
  }
  flush();
  return { lines: output, html };
}

/**
 * 计数 Markdown 内容：同时认 Setext 与 ATX 标题、两种围栏、`*`/`-` 列表与 GFM 表格，
 * 因此"规范化前"与"规范化后"的同一份正文得到同一组计数。
 * 围栏内的内容按原文计字符，不解析任何语法。
 */
export function countMarkdown(text: string): CoverageCounts {
  const prepared = prepareLines(text);
  const counts: CoverageCounts = {
    chars: 0,
    headings: 0,
    links: prepared.html.links,
    images: prepared.html.images,
    tables: prepared.html.tables,
    tableRows: prepared.html.tableRows,
    tableCells: prepared.html.tableCells,
    footnotes: 0,
  };
  const lines = prepared.lines;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';

    if (FENCE.test(line)) {
      let closed = false;
      for (index += 1; index < lines.length; index += 1) {
        const inner = lines[index] ?? '';
        if (FENCE.test(inner)) {
          closed = true;
          break;
        }
        counts.chars += countText(inner);
      }
      if (!closed) return counts;
      continue;
    }
    if (line.trim() === '') continue;

    const next = lines[index + 1];
    if (next !== undefined && SETEXT.test(next) && isSetextText(line)) {
      counts.headings += 1;
      counts.chars += countText(cleanInline(withoutBlockPrefix(line), counts));
      index += 1;
      continue;
    }

    if (THEMATIC.test(line)) continue;

    const body = stripQuote(line);
    if (ATX.test(body)) counts.headings += 1;

    if (TABLE_ROW.test(line)) {
      const block: string[] = [];
      while (index < lines.length && TABLE_ROW.test(lines[index] ?? '')) {
        block.push(lines[index] ?? '');
        index += 1;
      }
      index -= 1;
      const dividerAt = block.findIndex((row) => isTableDivider(row));
      // GFM 表格必须有分隔行；只有竖线的段落不是表格，按普通正文计。
      if (dividerAt !== 1) {
        for (const row of block) {
          counts.chars += countText(cleanInline(withoutBlockPrefix(row), counts));
        }
        continue;
      }
      const headerAt = 0;
      counts.tables += 1;
      for (let row = 0; row < block.length; row += 1) {
        if (isTableDivider(block[row] ?? '')) continue;
        counts.tableCells += cellCount(block[row] ?? '');
        if (row !== headerAt) counts.tableRows += 1;
        counts.chars += countText(cleanInline(withoutBlockPrefix(block[row] ?? ''), counts));
      }
      continue;
    }

    counts.chars += countText(cleanInline(withoutBlockPrefix(line), counts));
  }

  return counts;
}
