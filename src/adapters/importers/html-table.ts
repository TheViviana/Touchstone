import type { CoverageLimitation } from '@kernel';
import { resolveImageSource } from './assets';

/** 转换过程中如实上报的缺口：确认界面必须先看到它们，才允许人工确认。 */
export interface ConvertIssues {
  warnings: string[];
  limitations: CoverageLimitation[];
}

const SKIP = new Set(['TABLE', 'SCRIPT', 'STYLE', 'NOSCRIPT']);

function nearestTable(node: Element): Element | null {
  let current: Element | null = node.parentElement;
  while (current) {
    if (current.tagName === 'TABLE') return current;
    current = current.parentElement;
  }
  return null;
}

/** 只取属于本表的行：嵌套表格的行归内层表，不能算进外层。 */
function directRows(table: Element): Element[] {
  return [...table.querySelectorAll('tr')].filter((row) => nearestTable(row) === table);
}

function directCells(row: Element): Element[] {
  return [...row.children].filter((child) => child.tagName === 'TD' || child.tagName === 'TH');
}

function spanOf(cell: Element, name: 'colspan' | 'rowspan'): number {
  const value = Number(cell.getAttribute(name) ?? '1');
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1;
}

/** 单元格文本：块级换行压成空格，管道转义，避免撑坏 GFM 表格。 */
function cellText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
}

/**
 * 行内转 Markdown：链接、图片、强调按原文保留。
 * 嵌套表格整体跳过（由外层单独抽出为独立表格），避免同一段文字被计两次。
 */
export function inlineMarkdown(node: Element): string {
  let output = '';
  for (const child of [...node.childNodes]) {
    if (child.nodeType === 3) {
      output += (child.textContent ?? '').replace(/\s+/g, ' ');
      continue;
    }
    if (child.nodeType !== 1) continue;
    const element = child as Element;
    const tag = element.tagName.toUpperCase();
    if (SKIP.has(tag)) continue;
    const inner = inlineMarkdown(element);
    const trimmed = inner.trim();

    if (tag === 'BR') {
      output += ' ';
    } else if (tag === 'IMG') {
      const src = resolveImageSource(element);
      const alt = (element.getAttribute('alt') ?? '').trim();
      if (src !== '') output += `![${alt}](${src})`;
    } else if (tag === 'A') {
      const href = (element.getAttribute('href') ?? '').trim();
      if (href === '' || trimmed === '') output += inner;
      else output += `[${trimmed}](${href})`;
    } else if (tag === 'STRONG' || tag === 'B') {
      output += trimmed === '' ? inner : `**${trimmed}**`;
    } else if (tag === 'EM' || tag === 'I') {
      output += trimmed === '' ? inner : `_${trimmed}_`;
    } else if (tag === 'DEL' || tag === 'S') {
      output += trimmed === '' ? inner : `~~${trimmed}~~`;
    } else if (tag === 'CODE') {
      output += trimmed === '' ? '' : `\`${trimmed.replaceAll('`', '')}\``;
    } else {
      output += inner;
    }
  }
  return output;
}

function cellValue(cell: Element, table: Element, nested: string[]): string {
  for (const inner of cell.querySelectorAll('table')) {
    if (nearestTable(inner) === table) nested.push(tableToMarkdown(inner));
  }
  return cellText(inlineMarkdown(cell));
}

/** 按 colspan/rowspan 排成网格：colspan 展开补空，rowspan 在后续行留空格位。 */
function buildGrid(table: Element): { grid: string[][]; width: number; nested: string[] } {
  const rows = directRows(table);
  const grid: string[][] = [];
  const occupied: boolean[][] = [];
  const nested: string[] = [];
  let width = 0;

  rows.forEach((row, rowIndex) => {
    grid[rowIndex] ??= [];
    let column = 0;
    for (const cell of directCells(row)) {
      while (occupied[rowIndex]?.[column]) column += 1;
      const colspan = spanOf(cell, 'colspan');
      const rowspan = spanOf(cell, 'rowspan');
      grid[rowIndex]![column] = cellValue(cell, table, nested);
      width = Math.max(width, column + colspan);
      for (let r = rowIndex; r < rowIndex + rowspan; r += 1) {
        occupied[r] ??= [];
        for (let c = column; c < column + colspan; c += 1) occupied[r]![c] = true;
      }
      column += colspan;
    }
    width = Math.max(width, column);
  });

  return { grid, width, nested };
}

/**
 * 把任意形态的 `<table>` 落成 GFM：缺表头时用首行当表头（首行本来就是表头语义），
 * 没有行时保留原始 HTML；嵌套表抽出为紧随其后的独立表格。
 */
export function tableToMarkdown(table: Element, issues?: ConvertIssues): string {
  const { grid, width, nested } = buildGrid(table);
  if (grid.length === 0) return table.outerHTML ?? '';

  const columns = Math.max(width, 1);
  const filled = grid.map((row) => Array.from({ length: columns }, (_, index) => row[index] ?? ''));
  const [header, ...body] = filled;
  const line = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
  const divider = `| ${Array.from({ length: columns }, () => '---').join(' | ')} |`;
  const blocks = [[line(header ?? []), divider, ...body.map((cells) => line(cells))].join('\n')];

  if (nested.length > 0) {
    issues?.warnings.push('嵌套表已抽出为紧随其后的独立表格');
    blocks.push(...nested);
  }
  return blocks.join('\n\n');
}

/** 同一张表只替换一次；失败时原样保留 HTML 并登记能力缺口，绝不静默丢表。 */
export function convertTable(table: Element, issues: ConvertIssues): string {
  try {
    return tableToMarkdown(table, issues);
  } catch {
    issues.warnings.push('表格转换失败，已原样保留 HTML');
    issues.limitations.push({ metric: 'tables', detail: '表格转换失败，已原样保留 HTML' });
    return table.outerHTML ?? '';
  }
}
