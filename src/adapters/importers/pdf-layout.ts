import type { CoverageCounts, CoverageLimitation, UnmeasuredMetric } from '@kernel';
import { countText, zeroCounts } from '@kernel';
import type { DecorationCandidate } from './pdf-paragraph';
import { detectPageDecorations } from './pdf-paragraph';
import { fenceCodeBlock, locateCodeBlocks } from './pdf-code';
import { lineColumnsTable } from './pdf-table';
import type { PdfTableBlock as TableBlock } from './pdf-table-block';
import {
  applyTableLinks,
  buildTableFragments,
  isTableContinuation,
  mergeContinuedTable,
  tableMarkdown,
} from './pdf-table-block';
import type { ReflowLine, ReflowPage } from './pdf-reflow';
import { reflowPages } from './pdf-reflow';

export interface PdfTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** pdfjs 的字体标识与样式族名，供代码行等宽/字号聚类使用。 */
  fontName?: string;
  fontFamily?: string;
  /** 命中 `Link` 注释时的目标地址。 */
  link: string | null;
}

export interface PdfRule {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PdfLinkAnnotation {
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 一页的归一化布局：文本项、规则线、链接注释与内嵌图片数（不含 pdfjs 类型）。 */
interface PdfPageLayout {
  items: PdfTextItem[];
  rules: PdfRule[];
  links: PdfLinkAnnotation[];
  images: number;
}

export interface PdfPageInput {
  pageNumber: number;
  layout: PdfPageLayout;
}

export interface PdfLayoutResult {
  markdown: string;
  source: CoverageCounts;
  title: string;
  warnings: string[];
  limitations: CoverageLimitation[];
  unmeasured: UnmeasuredMetric[];
}

interface Line {
  text: string;
  size: number;
  y: number;
  x: number;
  /** 行右边缘，重排时用来判断是否排满一行。 */
  right: number;
  items: PdfTextItem[];
}

const MIN_PAGE_CHARS = 20;
const HEADING_SCALE = 1.15;
const HEADING_MAX_CHARS = 80;

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
    : (sorted[middle] ?? 0);
}

function cluster(values: readonly number[], tolerance: number): number[] {
  const sorted = [...values].sort((left, right) => left - right);
  const centers: number[] = [];
  for (const value of sorted) {
    const last = centers.at(-1);
    if (last === undefined || value - last > tolerance) centers.push(value);
  }
  return centers;
}

function nearestIndex(centers: readonly number[], value: number): number {
  let best = 0;
  let distance = Number.POSITIVE_INFINITY;
  centers.forEach((center, index) => {
    const gap = Math.abs(center - value);
    if (gap < distance) {
      distance = gap;
      best = index;
    }
  });
  return best;
}

/** 同一基线上按 x 间距切段：两栏正文不能被拼成一行，否则多列识别与行数都会错。 */
function groupLines(items: readonly PdfTextItem[]): Line[] {
  const visible = [...items]
    .filter((item) => item.text.trim() !== '')
    .sort((left, right) => right.y - left.y || left.x - right.x);
  const rows: PdfTextItem[][] = [];
  for (const item of visible) {
    const current = rows.at(-1);
    const tolerance = Math.max(2, item.height * 0.5);
    if (current && Math.abs((current[0]?.y ?? 0) - item.y) <= tolerance) {
      current.push(item);
      continue;
    }
    rows.push([item]);
  }

  const lines: Line[] = [];
  const pushSegment = (segment: PdfTextItem[]) => {
    if (segment.length === 0) return;
    const first = segment[0]!;
    lines.push({
      text: segment
        .map((item) => item.text.trim())
        .join(' ')
        .trim(),
      size: Math.max(...segment.map((item) => item.height)),
      y: first.y,
      x: first.x,
      right: Math.max(...segment.map((item) => item.x + item.width)),
      items: segment,
    });
  };

  for (const row of rows) {
    row.sort((left, right) => left.x - right.x);
    let segment: PdfTextItem[] = [];
    let end = Number.NEGATIVE_INFINITY;
    for (const item of row) {
      if (segment.length > 0 && item.x - end > Math.max(18, item.height * 1.5)) {
        pushSegment(segment);
        segment = [];
        end = Number.NEGATIVE_INFINITY;
      }
      segment.push(item);
      end = Math.max(end, item.x + item.width);
    }
    pushSegment(segment);
  }
  return lines;
}

/** 正文基线取"字符数最多的字号"（众数），避免标题字数多时把基线抬到标题档。 */
function baselineSize(pages: readonly PdfPageInput[]): number {
  const weights = new Map<number, number>();
  for (const page of pages) {
    for (const item of page.layout.items) {
      const chars = item.text.replace(/\s/g, '').length;
      weights.set(item.height, (weights.get(item.height) ?? 0) + chars);
    }
  }
  let baseline = 0;
  let best = -1;
  for (const [size, weight] of weights) {
    if (weight > best) {
      best = weight;
      baseline = size;
    }
  }
  return baseline;
}

/** 行对象的稳定键：跨两次分组（全局聚类与单页渲染）仍能对上同一行。 */
function lineKey(line: Line): string {
  return `${line.y.toFixed(1)}|${line.x.toFixed(1)}|${line.size.toFixed(1)}|${line.text}`;
}

/** 字号聚类映射标题层级：按字号降序取前三档，超出三档的仍归 h3。 */
function headingLevels(lines: readonly Line[], baseline: number): Map<string, number> {
  const sizes = [
    ...new Set(
      lines
        .filter(
          (line) => line.size >= baseline * HEADING_SCALE && line.text.length <= HEADING_MAX_CHARS,
        )
        .map((line) => Math.round(line.size * 10) / 10),
    ),
  ].sort((left, right) => right - left);
  const rank = new Map<number, number>();
  sizes.forEach((size, index) => rank.set(size, Math.min(index, 2) + 1));
  const levels = new Map<string, number>();
  for (const line of lines) {
    const level = rank.get(Math.round(line.size * 10) / 10);
    if (level !== undefined && line.text.length <= HEADING_MAX_CHARS) {
      levels.set(lineKey(line), level);
    }
  }
  return levels;
}

function isHorizontal(rule: PdfRule): boolean {
  return Math.abs(rule.y2 - rule.y1) <= 1 && Math.abs(rule.x2 - rule.x1) >= 20;
}

function isVertical(rule: PdfRule): boolean {
  return Math.abs(rule.x2 - rule.x1) <= 1 && Math.abs(rule.y2 - rule.y1) >= 20;
}

function horizontalSegments(rules: readonly PdfRule[]): PdfRule[] {
  return rules.filter(isHorizontal);
}

function verticalSegments(rules: readonly PdfRule[]): PdfRule[] {
  return rules.filter(isVertical);
}

function intersections(horizontal: readonly PdfRule[], vertical: readonly PdfRule[]): number {
  let total = 0;
  for (const h of horizontal) {
    const [left, right] = [Math.min(h.x1, h.x2), Math.max(h.x1, h.x2)];
    for (const v of vertical) {
      const [bottom, top] = [Math.min(v.y1, v.y2), Math.max(v.y1, v.y2)];
      if (v.x1 >= left - 2 && v.x1 <= right + 2 && h.y1 >= bottom - 2 && h.y1 <= top + 2) {
        total += 1;
      }
    }
  }
  return total;
}

function buildGrid(items: readonly PdfTextItem[]): { grid: string[][]; columns: number } | null {
  if (items.length === 0) return null;
  const size = median(items.map((item) => item.height)) || 10;
  const rowCenters = cluster(
    items.map((item) => item.y),
    Math.max(3, size * 0.5),
  ).sort((left, right) => right - left);
  const columnCenters = cluster(
    items.map((item) => item.x),
    Math.max(6, size * 0.8),
  );
  if (rowCenters.length < 2 || columnCenters.length < 2) return null;

  const grid: string[][] = rowCenters.map(() =>
    Array.from({ length: columnCenters.length }, () => ''),
  );
  for (const item of items) {
    const row = nearestIndex(rowCenters, item.y);
    const column = nearestIndex(columnCenters, item.x);
    const cell = grid[row]?.[column];
    if (cell === undefined) continue;
    grid[row]![column] = cell === '' ? item.text.trim() : `${cell} ${item.text.trim()}`;
  }
  return { grid, columns: columnCenters.length };
}

function rulesTable(page: PdfPageLayout): TableBlock | null {
  const horizontal = horizontalSegments(page.rules);
  const vertical = verticalSegments(page.rules);
  // 边框也会构成 2 横 2 竖，必须有内部横竖线才算表格，否则整页会被误判为一张表。
  if (horizontal.length < 3 || vertical.length < 3) return null;
  if (intersections(horizontal, vertical) < 6) return null;

  const xs = [
    ...horizontal.flatMap((rule) => [rule.x1, rule.x2]),
    ...vertical.map((rule) => rule.x1),
  ];
  const ys = [
    ...horizontal.map((rule) => rule.y1),
    ...vertical.flatMap((rule) => [rule.y1, rule.y2]),
  ];
  const box = {
    x1: Math.min(...xs),
    y1: Math.min(...ys),
    x2: Math.max(...xs),
    y2: Math.max(...ys),
  };
  const items = page.items.filter(
    (item) =>
      item.x >= box.x1 - 2 &&
      item.x <= box.x2 + 2 &&
      item.y >= box.y1 - 2 &&
      item.y <= box.y2 + 2 &&
      item.text.trim() !== '',
  );
  const built = buildGrid(items);
  if (!built) return null;
  return { bbox: box, grid: built.grid, columns: built.columns, confidence: 'rules' };
}

/** 多列长文本：没有任何结构证据时不能假装"没有表格"。 */
function multiColumnText(page: PdfPageLayout): boolean {
  const items = page.items.filter((item) => item.text.trim() !== '');
  if (items.length === 0) return false;
  const size = median(items.map((item) => item.height)) || 10;
  const centers = cluster(
    items.map((item) => item.x),
    Math.max(8, size * 1.2),
  );
  // 逐字排版会把一行拆成几十个单字文本项；这类页面同样无法判定表格，记 unreachable。
  const lines = groupLines(items);
  const averageItemLength =
    items.reduce((total, item) => total + item.text.trim().length, 0) / items.length;
  if (averageItemLength < 2.5 && lines.length >= 3 && lines.some((line) => line.items.length > 8)) {
    return true;
  }
  if (centers.length < 2) return false;
  const perColumn = centers.map(() => 0);
  for (const line of lines) {
    const index = nearestIndex(centers, line.x);
    perColumn[index] = (perColumn[index] ?? 0) + 1;
  }
  return perColumn.filter((count) => count >= 3).length >= 2;
}

function inside(bbox: TableBlock['bbox'], item: PdfTextItem): boolean {
  const y = item.y;
  return item.x >= bbox.x1 - 2 && item.x <= bbox.x2 + 2 && y >= bbox.y1 - 2 && y <= bbox.y2 + 2;
}

function inTable(block: TableBlock, line: Line): boolean {
  if (block.covered) return block.covered.has(`${line.y.toFixed(1)}|${line.x.toFixed(1)}`);
  return inside(block.bbox, line.items[0]!);
}

/** 链接文字在 PDF 里常被拆成逐字文本项；按同一目标合并成一条链接，避免一条注释被算成十几个链接。 */
interface TextRun {
  text: string;
  link: string | null;
}

function textRuns(items: readonly PdfTextItem[]): TextRun[] {
  const runs: TextRun[] = [];
  for (const item of items) {
    const last = runs.at(-1);
    if (last && last.link === item.link) {
      last.text += item.text;
      continue;
    }
    runs.push({ text: item.text, link: item.link });
  }
  return runs;
}

function runMarkdown(run: TextRun): string {
  if (run.link === null) return run.text;
  // 目标里的空格与圆括号会截断 Markdown 链接语法，按 URL 规则编码。
  const target = run.link.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
  // 链接文字里的换行会把 `[文字](URL)` 拆成两行，计数侧与渲染侧都会丢链接。
  const label = run.text.replace(/\s+/g, ' ').trim();
  return label === '' ? '' : `[${label}](${target})`;
}

function lineMarkdown(items: readonly PdfTextItem[]): string {
  return textRuns(items)
    .map(runMarkdown)
    .filter((part) => part !== '')
    .join(' ');
}

/** 单页排版：标题按字号层级、表格按识别结果重建，正文按行输出。 */
function detectTables(
  page: PdfPageInput,
  lines: readonly Line[],
  state: {
    warnings: string[];
    limitations: CoverageLimitation[];
    unreachable: Set<CoverageMetricKey>;
  },
): TableBlock[] {
  const tables: TableBlock[] = [];
  const fromRules = rulesTable(page.layout);
  if (fromRules) {
    tables.push(fromRules);
  } else {
    // 逐字文本项经 `groupLines` 后行文本带人工空格；表格单元格直接拼回原字符，避免命令/符号被拆开。
    const plainLines = lines.map((line) => ({
      ...line,
      text: line.items
        .map((item) => item.text)
        .join('')
        .trim(),
      fragments: buildTableFragments(line.items),
    }));
    const fromColumns = lineColumnsTable(plainLines);
    if (fromColumns.length > 0) {
      tables.push(...fromColumns);
      state.warnings.push(`第 ${page.pageNumber} 页表格按列对齐重建（无规则线）`);
      state.limitations.push({ metric: 'tables', detail: 'PDF 表格按列对齐重建，置信度中等' });
    } else if (multiColumnText(page.layout)) {
      state.unreachable.add('tables');
      state.warnings.push(`第 ${page.pageNumber} 页存在多列文本，无法判定表格结构`);
    }
  }
  let unmatchedLinks = 0;
  for (const table of tables) unmatchedLinks += applyTableLinks(table, page.layout.items);
  if (
    unmatchedLinks > 0 &&
    !state.limitations.some((limitation) => limitation.metric === 'links')
  ) {
    state.limitations.push({ metric: 'links', detail: '表格单元格内少量链接文字未能定位' });
  }
  return tables;
}

/** 单页行数据：先按行给出分类所需的几何信息，再交给 `pdf-reflow` 做标题/目录/正文重排。 */
function buildPageEntries(
  lines: readonly Line[],
  levels: Map<string, number>,
  tables: readonly TableBlock[],
  decorations: ReadonlySet<DecorationCandidate>,
  baseline: number,
): ReflowLine[] {
  const entries: ReflowLine[] = [];
  const rendered = new Set<TableBlock>();
  const codeAt = locateCodeBlocks(
    lines,
    baseline,
    (line) =>
      !levels.has(lineKey(line)) &&
      !decorations.has(line) &&
      !tables.some((block) => inTable(block, line)),
  );
  for (const [index, line] of lines.entries()) {
    const code = codeAt.get(index);
    if (code) {
      if (code.start) {
        entries.push({
          text: '',
          markdown: '',
          level: null,
          x: code.block.x,
          y: code.block.y,
          right: code.block.right,
          size: code.block.size,
          codeBlock: fenceCodeBlock(code.block.code),
        });
      }
      continue;
    }
    const table = tables.find((block) => inTable(block, line));
    if (table) {
      if (!table.merged && !rendered.has(table)) {
        rendered.add(table);
        entries.push({
          text: '',
          markdown: '',
          level: null,
          x: table.bbox.x1,
          y: line.y,
          right: table.bbox.x2,
          size: line.size,
          table: tableMarkdown(table),
        });
      }
      continue;
    }
    const level = levels.get(lineKey(line));
    const text = lineMarkdown(line.items);
    // 正文里以 # 开头的行不是标题，转义后计数侧才不会把它当 ATX。
    const body = level === undefined ? text.replace(/^(\s{0,3})(#{1,6}\s)/, '$1\\$2') : text;
    entries.push({
      text: line.text,
      markdown: level === undefined ? body : `${'#'.repeat(level)} ${body}`,
      level: level ?? null,
      x: line.x,
      y: line.y,
      right: line.right,
      size: line.size,
      pageDecoration: decorations.has(line),
    });
  }
  return entries;
}

type CoverageMetricKey = 'tables' | 'images';

export function buildPdfMarkdown(
  pages: readonly PdfPageInput[],
  options: { emptyPages?: readonly number[] } = {},
): PdfLayoutResult {
  const warnings: string[] = [];
  const limitations: CoverageLimitation[] = [];
  const unreachable = new Set<CoverageMetricKey>();
  const emptyPages = options.emptyPages ?? [];
  if (emptyPages.length > 0) warnings.push(`${emptyPages.length} 页无文本层，已跳过`);

  const pageLines = pages.map((page) => groupLines(page.layout.items));
  const allLines = pageLines.flat();
  const baseline = baselineSize(pages);
  const levels = headingLevels(allLines, baseline);
  const decorations = detectPageDecorations(pageLines);

  const pageTables = pages.map((page, index) =>
    detectTables(page, pageLines[index]!, { warnings, limitations, unreachable }),
  );
  let continuedTable: TableBlock | null = null;
  let carryAtBottom = false;
  for (const [index, lines] of pageLines.entries()) {
    const tables = pageTables[index]!;
    if (tables.length === 0) {
      continuedTable = null;
      carryAtBottom = false;
      continue;
    }
    const visible = lines.filter((line) => !decorations.has(line));
    const visibleTop = visible.reduce(
      (top, line) => Math.max(top, line.y),
      Number.NEGATIVE_INFINITY,
    );
    const visibleBottom = visible.reduce(
      (bottom, line) => Math.min(bottom, line.y),
      Number.POSITIVE_INFINITY,
    );
    const first = tables[0]!;
    const firstAtTop = first.bbox.y2 >= visibleTop - 3;
    if (
      continuedTable &&
      carryAtBottom &&
      firstAtTop &&
      isTableContinuation(continuedTable, first)
    ) {
      mergeContinuedTable(continuedTable, first);
      first.merged = true;
    }
    const lastActive = tables.filter((table) => !table.merged).at(-1);
    if (lastActive) {
      continuedTable = lastActive;
      carryAtBottom = lastActive.bbox.y1 <= visibleBottom + 3;
    } else if (first.merged) {
      carryAtBottom = first.bbox.y1 <= visibleBottom + 3;
    }
  }

  const source = zeroCounts();
  const imagePages: number[] = [];
  const reflowPagesInput: ReflowPage[] = [];

  for (const [index, page] of pages.entries()) {
    const lines = pageLines[index]!;
    const visibleChars = lines.reduce((total, line) => total + countText(line.text), 0);
    const tables = pageTables[index]!;
    const entries = buildPageEntries(lines, levels, tables, decorations, baseline);
    // 被跳过的空页/装饰页不能计入源侧，否则源侧会凭空多出链接、图片与表格。
    if (visibleChars < MIN_PAGE_CHARS && entries.length === 0) continue;

    source.chars += visibleChars;
    source.links += lines.reduce(
      (total, line) => total + textRuns(line.items).filter((run) => run.link !== null).length,
      0,
    );
    source.images += page.layout.images;
    if (page.layout.images > 0) imagePages.push(page.pageNumber);
    source.headings += lines.filter(
      (line) => levels.has(lineKey(line)) && !tables.some((block) => inTable(block, line)),
    ).length;
    // 表格的源侧计数来自同一套识别结果：源侧与输出侧必须同口径才能比较。
    for (const block of tables) {
      if (block.merged) continue;
      source.tables += 1;
      source.tableRows += Math.max(0, block.grid.length - 1);
      source.tableCells += block.grid.length * block.columns;
    }
    reflowPagesInput.push({ pageNumber: page.pageNumber, lines: entries });
  }

  if (imagePages.length > 0) {
    unreachable.add('images');
    warnings.push(`第 ${imagePages.join('、')} 页有内嵌图片 ${source.images} 张，本轮只计数不抽取`);
    limitations.push({ metric: 'images', detail: 'PDF 内嵌图片本轮不抽取，仅计数' });
  }

  const unmeasured: UnmeasuredMetric[] = [...unreachable].map((metric) => ({
    metric,
    reason: 'unreachable',
  }));

  const titleLine = allLines.find((line) => levels.has(lineKey(line))) ?? allLines[0];
  return {
    markdown: `${reflowPages(reflowPagesInput)}\n`,
    source,
    title: titleLine?.text ?? '',
    warnings,
    limitations,
    unmeasured,
  };
}
