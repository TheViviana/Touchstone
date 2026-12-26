import type { CoverageBlock, CoverageBlockType } from '@kernel';

/**
 * MinerU Middle JSON → 版面块。同时接受两种真实形态：
 * - `docvortex.middle 2.0`（实测 4.4.6）：`pages[].blocks[]`，块文本在 `content[].content`，
 *   表格 HTML 也在 `content[].content`；`bbox` 是 0–1 归一化坐标。
 * - 早期 `pdf_info[].para_blocks[].lines[].spans[]`：字段还在用就继续认，不做版本猜测。
 * 认不出的块只保留文本、不猜结构；表格没有 HTML 时结构算不可测。
 */

const ROW = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
const CELL = /<t[dh]\b([^>]*)>/gi;
const COLSPAN = /colspan\s*=\s*["']?(\d+)/i;
const TAG = /<[^>]+>/g;

/** 块类型映射；`page_number` 归入页脚，避免页码混进正文。 */
const TYPE_MAP: Record<string, CoverageBlockType> = {
  doc_title: 'heading',
  paragraph_title: 'heading',
  title: 'heading',
  heading: 'heading',
  text: 'text',
  list: 'text',
  index: 'text',
  code: 'text',
  aside_text: 'text',
  ref_text: 'text',
  reference: 'text',
  page_footnote: 'text',
  footnote: 'text',
  inline_equation: 'text',
  figure_caption: 'text',
  table_caption: 'text',
  table_footnote: 'text',
  footnote_definition: 'text',
  algorithm: 'text',
  table: 'table',
  table_body: 'table',
  image: 'image',
  figure: 'image',
  image_body: 'image',
  chart: 'image',
  flowchart: 'image',
  interline_equation: 'formula',
  equation: 'formula',
  display_equation: 'formula',
  formula: 'formula',
  header: 'header',
  footer: 'footer',
  page_number: 'footer',
};

type Dict = Record<string, unknown>;

function asDict(value: unknown): Dict | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Dict)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') return value;
  }
  return null;
}

function numberArray(value: unknown): number[] {
  return asArray(value)
    .map(Number)
    .filter((item) => Number.isFinite(item));
}

function bboxOf(block: Dict): [number, number, number, number] {
  const values = numberArray(block.bbox);
  const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = values;
  return [x1, y1, x2, y2];
}

function spanText(block: Dict): string {
  let text = '';
  for (const line of asArray(block.lines)) {
    const lineDict = asDict(line);
    if (!lineDict) continue;
    const lineContent = firstString(lineDict.content, lineDict.text);
    if (lineContent) {
      text += lineContent;
      continue;
    }
    for (const span of asArray(lineDict.spans)) {
      const spanDict = asDict(span);
      if (!spanDict) continue;
      text += firstString(spanDict.content, spanDict.text) ?? '';
    }
  }
  return text;
}

/** 块文本：新形态看 `content[]`，旧形态看 `lines[].spans[]`，表格文本就是 HTML 本身。 */
function blockText(block: Dict): string {
  const direct = firstString(block.content, block.text);
  if (direct) return direct;
  let text = '';
  for (const item of asArray(block.content)) {
    const dict = asDict(item);
    if (!dict) continue;
    text += firstString(dict.content, dict.text) ?? '';
  }
  if (text !== '') return text;
  return spanText(block);
}

function plainText(html: string): string {
  return html
    .replace(TAG, '')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .trim();
}

/** 表结构：`<tr>` 数减表头为数据行；单元格按 `colspan` 展开后计。 */
export function tableShape(html: string): { rows: number; cells: number } | null {
  const rows = [...html.matchAll(ROW)];
  if (rows.length === 0) return null;
  let cells = 0;
  for (const row of rows) {
    for (const cell of (row[1] ?? '').matchAll(CELL)) {
      const span = Number(COLSPAN.exec(cell[1] ?? '')?.[1] ?? '1');
      cells += Number.isFinite(span) && span > 0 ? span : 1;
    }
  }
  return { rows: Math.max(0, rows.length - 1), cells };
}

function tableHtml(block: Dict): string {
  const raw = blockText(block);
  if (/^<table/i.test(raw.trim())) return raw;
  return firstString(block.html) ?? '';
}

function blockFrom(value: unknown, page: number): CoverageBlock | null {
  const block = asDict(value);
  if (!block) return null;
  const rawType = firstString(block.type) ?? '';
  const text = blockText(block);
  const mapped = TYPE_MAP[rawType];
  // 上游新增类型不丢弃也不猜结构：归为 unknown 并记录原始类型名，交给审计告警与报告计数。
  const type = mapped ?? (rawType === '' && text === '' ? null : 'unknown');
  if (!type) return null;

  const level = Number(block.level);
  const html = type === 'table' ? tableHtml(block) : '';
  const shaped = html ? tableShape(html) : null;
  const body = type === 'table' ? plainText(html) || text : text;

  return {
    page,
    bbox: bboxOf(block),
    type,
    ...(type === 'unknown' ? { unknownType: rawType === '' ? '未标注' : rawType } : {}),
    ...(type === 'heading' ? { level: Number.isInteger(level) && level > 0 ? level : 1 } : {}),
    ...(body !== '' ? { text: body } : {}),
    ...(shaped ? { table: shaped } : {}),
  };
}

/** 一页里既算正文块也算丢弃块（页眉页脚常单列在 discarded_blocks）。 */
export function blocksFromMiddleJson(raw: unknown): CoverageBlock[] {
  const root = asDict(raw);
  if (!root) return [];
  const pages = Array.isArray(root.pages) ? asArray(root.pages) : asArray(root.pdf_info);
  const blocks: CoverageBlock[] = [];

  pages.forEach((value, index) => {
    const page = asDict(value);
    if (!page) return;
    const pageIndex = Number(page.page_idx);
    const pageNumber = Number.isInteger(pageIndex) && pageIndex >= 0 ? pageIndex + 1 : index + 1;
    for (const key of ['blocks', 'para_blocks', 'discarded_blocks']) {
      for (const candidate of asArray(page[key])) {
        const block = blockFrom(candidate, pageNumber);
        if (block) blocks.push(block);
      }
    }
  });
  return blocks;
}

/** 表格块里没拿到结构时，这三个指标都不可测，不能记 0。 */
export function hasUnstructuredTable(blocks: readonly CoverageBlock[]): boolean {
  return blocks.some((block) => block.type === 'table' && block.table === undefined);
}

export function imageBlockCount(blocks: readonly CoverageBlock[]): number {
  return blocks.filter((block) => block.type === 'image').length;
}
