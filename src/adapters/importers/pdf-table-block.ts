/**
 * PDF 表格块的呈现与跨页续接：把 `pdf-table.ts` 的几何结果合并跨页续表、
 * 还原表内链接与横向合并单元格，并渲染为 GFM / HTML 表格。纯函数、零 IO。
 */
import type { PdfTableFragment, TableCellSpan } from './pdf-table';
import { normalizeTableCellText } from './pdf-table';

export interface PdfTableBlock {
  bbox: { x1: number; y1: number; x2: number; y2: number };
  grid: string[][];
  columns: number;
  confidence: 'rules' | 'columns';
  /** 按列对齐重建的表格用精确行集合判断归属；规则线表格仍按 bbox。 */
  covered?: ReadonlySet<string>;
  spans?: TableCellSpan[];
  links?: PdfTableLink[];
  /** 被上一页续表吸收：本页仍隐藏这些源行，但不再单独渲染一张表。 */
  merged?: boolean;
}

export interface PdfTableLink {
  label: string;
  target: string;
}

export interface TableFragmentItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/u;

/** 物理行按较大的列间空白切成片段；CJK 紧排间隔为 0，英文词间空白也远小于列间距。 */
export function buildTableFragments(items: readonly TableFragmentItem[]): PdfTableFragment[] {
  const sorted = [...items].sort((left, right) => left.x - right.x);
  const fragments: PdfTableFragment[] = [];
  let current: TableFragmentItem[] = [];
  let end = Number.NEGATIVE_INFINITY;
  const push = () => {
    if (current.length === 0) return;
    const first = current[0]!;
    fragments.push({
      text: current
        .map((item) => item.text)
        .join('')
        .trim(),
      x: first.x,
      right: Math.max(...current.map((item) => item.x + item.width)),
    });
  };
  for (const item of sorted) {
    if (current.length > 0 && item.x - end > Math.max(6, item.height * 0.8)) {
      push();
      current = [];
      end = Number.NEGATIVE_INFINITY;
    }
    current.push(item);
    end = Math.max(end, item.x + item.width);
  }
  push();
  return fragments;
}

function inside(block: PdfTableBlock, item: { x: number; y: number }): boolean {
  const { bbox } = block;
  return (
    item.x >= bbox.x1 - 2 && item.x <= bbox.x2 + 2 && item.y >= bbox.y1 - 2 && item.y <= bbox.y2 + 2
  );
}

interface LinkItem extends TableFragmentItem {
  link: string | null;
}

/**
 * 把落在表格区域内的链接文本放回对应单元格（后续渲染为 Markdown 链接或 HTML `<a>`）。
 * 返回未能在网格中找到文字的链接数，大于 0 时由调用方登记 limitations。
 */
export function applyTableLinks(block: PdfTableBlock, items: readonly LinkItem[]): number {
  const visible = items.filter((item) => item.text.trim() !== '' && inside(block, item));
  visible.sort((left, right) => right.y - left.y || left.x - right.x);
  const rows: LinkItem[][] = [];
  for (const item of visible) {
    const current = rows.at(-1);
    const tolerance = Math.max(2, item.height * 0.5);
    if (current && Math.abs((current[0]?.y ?? 0) - item.y) <= tolerance) current.push(item);
    else rows.push([item]);
  }
  const candidates: PdfTableLink[] = [];
  for (const row of rows) {
    row.sort((left, right) => left.x - right.x);
    let link: string | null = null;
    let text = '';
    const flush = () => {
      const label = normalizeTableCellText(text).trim();
      if (link !== null && label !== '') candidates.push({ label, target: link });
      link = null;
      text = '';
    };
    for (const item of row) {
      if (item.link === null) {
        flush();
        continue;
      }
      if (link !== item.link) {
        flush();
        link = item.link;
      }
      text += item.text;
    }
    flush();
  }
  let unmatched = 0;
  for (const candidate of candidates) {
    const present = block.grid.some((row) =>
      row.some((cell) => normalizeTableCellText(cell).includes(candidate.label)),
    );
    if (!present) {
      unmatched += 1;
      continue;
    }
    block.links ??= [];
    block.links.push(candidate);
  }
  return unmatched;
}

function headerKey(block: PdfTableBlock): string {
  return (block.grid[0] ?? []).map((cell) => normalizeTableCellText(cell)).join('\u0000');
}

/** 下一页首表与上一页末表列数、表头完全一致时，视为同一张表的跨页续表。 */
export function isTableContinuation(previous: PdfTableBlock, next: PdfTableBlock): boolean {
  if (previous.columns !== next.columns) return false;
  if (previous.grid.length === 0 || next.grid.length === 0) return false;
  return headerKey(previous) === headerKey(next);
}

function appendContinuation(left: string, right: string): string {
  if (left === '') return right;
  if (right === '') return left;
  if (/[-‐‑–]$/u.test(left)) return `${left}${right}`;
  const a = left.slice(-1);
  const b = right.slice(0, 1);
  return `${left}${CJK.test(a) || CJK.test(b) ? '' : ' '}${right}`;
}

/**
 * 把续表并入上一页的表格：去掉重复表头；页首左列为空的部分行并回上一条记录；
 * 其余数据行追加，并把续表上的横向合并单元格行号平移到合并后的网格。
 */
export function mergeContinuedTable(previous: PdfTableBlock, next: PdfTableBlock): void {
  const rows = next.grid.slice(1);
  const previousLast = previous.grid.length - 1;
  let index = 0;
  while (index < rows.length) {
    const row = rows[index]!;
    const nonEmpty = row.filter((cell) => cell.trim() !== '').length;
    if (row[0]?.trim() !== '' || nonEmpty === 0 || nonEmpty >= next.columns) break;
    if (previousLast >= 1) {
      const target = previous.grid[previousLast]!;
      for (let col = 0; col < next.columns; col += 1) {
        const addition = row[col] ?? '';
        if (addition !== '') target[col] = appendContinuation(target[col] ?? '', addition);
      }
    }
    index += 1;
  }
  for (let rowIndex = index; rowIndex < rows.length; rowIndex += 1) {
    const targetRow = previous.grid.length;
    previous.grid.push([...(rows[rowIndex] ?? [])]);
    const sourceGridRow = rowIndex + 1;
    for (const span of next.spans ?? []) {
      if (span.row !== sourceGridRow) continue;
      previous.spans ??= [];
      previous.spans.push({ row: targetRow, col: span.col, span: span.span });
    }
  }
  if (next.links && next.links.length > 0) {
    previous.links = [...(previous.links ?? []), ...next.links];
  }
}

function escapeGfmCell(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function encodeTarget(target: string): string {
  return target.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
}

function renderCell(
  text: string,
  links: readonly PdfTableLink[] | undefined,
  used: Set<number>,
  html: boolean,
): string {
  const escape = html ? escapeHtml : escapeGfmCell;
  let rest = text;
  let output = '';
  while (rest !== '') {
    let bestIndex = Number.POSITIVE_INFINITY;
    let bestLink = -1;
    links?.forEach((link, index) => {
      if (used.has(index) || link.label === '') return;
      const at = rest.indexOf(link.label);
      if (at < 0) return;
      if (
        at < bestIndex ||
        (at === bestIndex && link.label.length > (links[bestLink]?.label.length ?? 0))
      ) {
        bestIndex = at;
        bestLink = index;
      }
    });
    if (bestLink < 0) {
      output += escape(rest);
      break;
    }
    const link = links![bestLink]!;
    output += escape(rest.slice(0, bestIndex));
    output += html
      ? `<a href="${escapeHtml(encodeTarget(link.target))}">${escapeHtml(link.label)}</a>`
      : `[${escapeGfmCell(link.label)}](${encodeTarget(link.target)})`;
    used.add(bestLink);
    rest = rest.slice(bestIndex + link.label.length);
  }
  return output;
}

function renderGrid(block: PdfTableBlock, html: boolean): string[][] {
  const used = new Set<number>();
  return Array.from({ length: block.grid.length }, (_, row) =>
    Array.from({ length: block.columns }, (_, col) =>
      renderCell(block.grid[row]?.[col] ?? '', block.links, used, html),
    ),
  );
}

function htmlTable(block: PdfTableBlock, cells: readonly string[][]): string {
  const spans = new Map<number, number>();
  for (const span of block.spans ?? []) spans.set(span.row * block.columns + span.col, span.span);
  const lines = ['<table>'];
  cells.forEach((row, rowIndex) => {
    const tag = rowIndex === 0 ? 'th' : 'td';
    const parts: string[] = [];
    for (let col = 0; col < block.columns; col += 1) {
      const span = spans.get(rowIndex * block.columns + col);
      const attr = span !== undefined && span > 1 ? ` colspan="${span}"` : '';
      parts.push(`<${tag}${attr}>${row[col] ?? ''}</${tag}>`);
      if (span !== undefined && span > 1) col += span - 1;
    }
    lines.push(`<tr>${parts.join('')}</tr>`);
  });
  lines.push('</table>');
  return lines.join('\n');
}

export function tableMarkdown(block: PdfTableBlock): string {
  const hasSpans = (block.spans ?? []).some((span) => span.span > 1);
  const cells = renderGrid(block, hasSpans);
  if (hasSpans) return htmlTable(block, cells);
  const line = (row: readonly string[]) => `| ${row.join(' | ')} |`;
  const divider = `| ${Array.from({ length: block.columns }, () => '---').join(' | ')} |`;
  const [header, ...body] = cells;
  return [line(header ?? []), divider, ...body.map((row) => line(row))].join('\n');
}
