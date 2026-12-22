import type { CoverageCounts } from '@kernel';
import { countText } from '@kernel';
import { resolveImageSource } from './assets';

function nearestTable(node: Element): Element | null {
  let current: Element | null = node.parentElement;
  while (current) {
    if (current.tagName === 'TABLE') return current;
    current = current.parentElement;
  }
  return null;
}

function directRows(table: Element): Element[] {
  return [...table.querySelectorAll('tr')].filter((row) => nearestTable(row) === table);
}

function directCells(row: Element): Element[] {
  return [...row.children].filter((child) => child.tagName === 'TD' || child.tagName === 'TH');
}

function spanOf(cell: Element): number {
  const value = Number(cell.getAttribute('colspan') ?? '1');
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1;
}

/**
 * 表格按"表 + 数据行 + 单元格"三项计：每张表恰好一行表头（有 `thead` 用其首行，
 * 否则首行就是表头），单元格按 `colspan` 展开后的宽度计，与输出侧同口径。
 */
function countTables(root: Element): Pick<CoverageCounts, 'tables' | 'tableRows' | 'tableCells'> {
  const counts = { tables: 0, tableRows: 0, tableCells: 0 };
  for (const table of root.querySelectorAll('table')) {
    counts.tables += 1;
    const rows = directRows(table);
    counts.tableRows += Math.max(0, rows.length - 1);
    for (const row of rows) {
      for (const cell of directCells(row)) counts.tableCells += spanOf(cell);
    }
  }
  return counts;
}

/**
 * 源文档（HTML/EPUB 章节）侧的计数：以清洗后的正文根节点为准，只数可见结构与字符。
 * 字符口径与 `countMarkdown` 的正文一致（非空白可见字符），链接文字照常计入，
 * 因此源与 Markdown 输出的比值代表内容是否丢失，而不是标记法是否相同。
 */
export function countDom(root: Element): CoverageCounts {
  let links = 0;
  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href')?.trim() ?? '';
    const text = anchor.textContent?.trim() ?? '';
    if (href !== '' && text !== '') links += 1;
  }

  let images = 0;
  for (const image of root.querySelectorAll('img')) {
    if (resolveImageSource(image) !== '') images += 1;
  }

  return {
    chars: countText(root.textContent ?? ''),
    headings: root.querySelectorAll('h1, h2, h3, h4, h5, h6').length,
    links,
    images,
    ...countTables(root),
    footnotes: 0,
  };
}
