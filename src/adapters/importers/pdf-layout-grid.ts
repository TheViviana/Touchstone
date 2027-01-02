/** PDF 版式分析的几何/表格识别辅助：字号与坐标聚类、规则线表格、多列文本检测与表格命中判断。 */
import type { PdfPageLayout, PdfRule, PdfTextItem } from './pdf-layout';
import type { PdfTableBlock } from './pdf-table-block';

export interface PdfLine {
  text: string;
  size: number;
  y: number;
  x: number;
  /** 行右边缘，重排时用来判断是否排满一行。 */
  right: number;
  items: PdfTextItem[];
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
    : (sorted[middle] ?? 0);
}

export function cluster(values: readonly number[], tolerance: number): number[] {
  const sorted = [...values].sort((left, right) => left - right);
  const centers: number[] = [];
  for (const value of sorted) {
    const last = centers.at(-1);
    if (last === undefined || value - last > tolerance) centers.push(value);
  }
  return centers;
}

export function nearestIndex(centers: readonly number[], value: number): number {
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

/** 同一基线上按 x 间距切段：两栏正文不能被拼成一行，否则多列识别与行数都会错。 */
export function groupLines(items: readonly PdfTextItem[]): PdfLine[] {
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

  const lines: PdfLine[] = [];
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

export function rulesTable(page: PdfPageLayout): PdfTableBlock | null {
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

/**
 * 预检用的多栏版面判定：同一水平行上有两段明显分离的文本，且这种行达到 3 行并占全页 20% 以上。
 * 与 `multiColumnText` 不同：后者把所有左缘聚类都当作列，普通缩进/列表/页眉也会命中，不适合做整书路由。
 */
export function multiColumnLayout(page: PdfPageLayout): boolean {
  const items = page.items.filter((item) => item.text.trim() !== '');
  if (items.length < 6) return false;
  const rows: PdfLine[][] = [];
  for (const line of groupLines(items)) {
    const current = rows.at(-1);
    const tolerance = Math.max(2, line.size * 0.5);
    if (current && Math.abs((current[0]?.y ?? 0) - line.y) <= tolerance) current.push(line);
    else rows.push([line]);
  }
  const multiColumnRows = rows.filter((row) => {
    if (row.length < 2) return false;
    const sorted = [...row].sort((left, right) => left.x - right.x);
    return sorted.some((line, index) => {
      const previous = sorted[index - 1];
      return previous !== undefined && line.x - previous.right >= Math.max(12, line.size * 1.5);
    });
  });
  return multiColumnRows.length >= 3 && multiColumnRows.length / rows.length >= 0.2;
}

/** 多列长文本：没有任何结构证据时不能假装"没有表格"。 */
export function multiColumnText(page: PdfPageLayout): boolean {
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

function inside(bbox: PdfTableBlock['bbox'], item: PdfTextItem): boolean {
  const y = item.y;
  return item.x >= bbox.x1 - 2 && item.x <= bbox.x2 + 2 && y >= bbox.y1 - 2 && y <= bbox.y2 + 2;
}

export function inTable(
  block: PdfTableBlock,
  line: { y: number; x: number; items: readonly PdfTextItem[] },
): boolean {
  if (block.covered) return block.covered.has(`${line.y.toFixed(1)}|${line.x.toFixed(1)}`);
  return inside(block.bbox, line.items[0]!);
}
