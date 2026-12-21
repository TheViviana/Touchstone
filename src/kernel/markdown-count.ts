import type { CoverageCounts } from './coverage';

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
const EMPHASIS = /(\*\*|__|\*|_|~~)/g;

/** 可见字符数：去掉空白后的长度，跨格式（DOM 文本 / PDF 抽取文本 / Markdown）同一口径。 */
export function countText(text: string): number {
  return text.replace(/\s/g, '').length;
}

/**
 * 只数"看得见的内容"：链接 URL、图片替代文本、表格分隔行、页锚点注释与强调符号都不占字符。
 * 源文与清洗结果走同一函数，比值才代表内容是否丢失，而不是标记法是否相同。
 */
function cleanInline(line: string, counts: CoverageCounts): string {
  let text = line.replace(COMMENT, '');
  text = text.replace(IMAGE, () => {
    counts.images += 1;
    return '';
  });
  text = text.replace(LINK, (_match, label: string) => {
    counts.links += 1;
    return label;
  });
  text = text.replace(FOOTNOTE, () => {
    counts.footnotes += 1;
    return '';
  });
  text = text.replace(INLINE_CODE, (_match, code: string) => code);
  text = text.replace(ESCAPE, '$1');
  text = text.replace(EMPHASIS, '');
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

/**
 * 计数 Markdown 内容：同时认 Setext 与 ATX 标题、两种围栏、`*`/`-` 列表与 GFM 表格，
 * 因此"规范化前"与"规范化后"的同一份正文得到同一组计数。
 * 围栏内的内容按原文计字符，不解析任何语法。
 */
export function countMarkdown(text: string): CoverageCounts {
  const counts: CoverageCounts = {
    chars: 0,
    headings: 0,
    links: 0,
    images: 0,
    tables: 0,
    footnotes: 0,
  };
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let inFence = false;
  let inTable = false;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';

    if (FENCE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      counts.chars += countText(line);
      continue;
    }
    if (line.trim() === '') {
      inTable = false;
      continue;
    }

    const next = lines[index + 1];
    if (next !== undefined && SETEXT.test(next) && isSetextText(line)) {
      counts.headings += 1;
      counts.chars += countText(cleanInline(withoutBlockPrefix(line), counts));
      index += 1;
      continue;
    }

    if (THEMATIC.test(line)) {
      inTable = false;
      continue;
    }

    const body = stripQuote(line);
    if (ATX.test(body)) counts.headings += 1;

    if (TABLE_ROW.test(line)) {
      if (!inTable) {
        counts.tables += 1;
        inTable = true;
      }
      if (isTableDivider(line)) continue;
    } else {
      inTable = false;
    }

    counts.chars += countText(cleanInline(withoutBlockPrefix(line), counts));
  }

  return counts;
}
