/**
 * PDF 无规则线表格：先用行文本重新聚类列，再按左列纵向起点切分记录，
 * 把同一单元格内折行的多行文本合并回一个 GFM 单元格。
 * 纯函数、零 IO；逐字排版（每个字符都是一个文本项）经 `groupLines` 分行后仍可用。
 */

export interface PdfTableFragment {
  text: string;
  x: number;
  right: number;
}

export interface PdfTableLine {
  text: string;
  x: number;
  y: number;
  right: number;
  size: number;
  /** 物理行内按较大空白切开的片段；用于把贴到下一列起始位置的跨列溢出行拆回两列。 */
  fragments?: readonly PdfTableFragment[];
  /** 拆分/虚拟化后仍指向原始物理行的坐标键，供调用方精确隐藏已入表源行。 */
  originKey?: string;
}

export interface TableCellSpan {
  row: number;
  col: number;
  span: number;
}

export interface LineTableBlock {
  bbox: { x1: number; y1: number; x2: number; y2: number };
  grid: string[][];
  columns: number;
  confidence: 'columns';
  /** 真正进入表格网格的源行坐标键；bbox 内未入表的离群行仍按正文渲染，避免被吞字。 */
  covered: ReadonlySet<string>;
  /** 横向合并单元格（文本跨过下一列起始位置）；无则输出 GFM。 */
  spans?: TableCellSpan[];
}

const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/u;
const MAX_COLUMNS = 12;
const MAX_COLUMN_WIDTH_RATIO = 0.9;
const MAX_AVERAGE_LINE_CHARS = 18;
const COLUMN_TOLERANCE_RATIO = 1.6;
const OUTLIER_WIDTH_FACTOR = 5;
const RECORD_GAP_RATIO = 2.2;
const BAND_GAP_RATIO = 3.8;
const ROW_TOLERANCE_RATIO = 0.5;

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
    : (sorted[middle] ?? 0);
}

/** 逐字排版文本项间带空格：压掉紧邻 CJK/中文标点的空格，保留英文单词间空格。 */
export function normalizeTableCellText(text: string): string {
  return text.trim().replace(/\s+/gu, (_space: string, offset: number, whole: string) => {
    const previous = whole[offset - 1] ?? '';
    const next = whole[offset + _space.length] ?? '';
    return CJK.test(previous) || CJK.test(next) ? '' : ' ';
  });
}

function joinCellParts(left: string, right: string): string {
  if (left === '') return right;
  if (right === '') return left;
  // 日期/路径/URL 在连字符处折行时原样衔接。
  if (/[-‐‑–]$/u.test(left)) return `${left}${right}`;
  const a = left.slice(-1);
  const b = right.slice(0, 1);
  return `${left}${CJK.test(a) || CJK.test(b) ? '' : ' '}${right}`;
}

function lineWidth(line: PdfTableLine): number {
  return Math.abs(line.right - line.x);
}

function joinParts(parts: readonly string[]): string {
  let value = '';
  for (const part of parts) value = joinCellParts(value, normalizeTableCellText(part));
  return value;
}

interface ColumnCluster {
  x: number;
  members: PdfTableLine[];
}

interface TableEntry {
  text: string;
  x: number;
  y: number;
  size: number;
  col: number;
  key: string;
  right: number;
}

function coordKey(line: PdfTableLine): string {
  return `${line.y.toFixed(1)}|${line.x.toFixed(1)}`;
}

interface AtomicRow {
  y: number;
  size: number;
  entries: TableEntry[];
}

interface RecordBlock {
  startY: number;
  entries: TableEntry[];
}

function buildColumns(lines: readonly PdfTableLine[], contentWidth: number): ColumnCluster[] {
  const short = lines.filter((line) => {
    const width = lineWidth(line);
    return width > 0 && width <= contentWidth * MAX_COLUMN_WIDTH_RATIO;
  });
  if (short.length === 0) return [];
  const size = median(short.map((line) => line.size)) || 10;
  const tolerance = Math.max(10, size * COLUMN_TOLERANCE_RATIO);
  const sorted = [...short].sort((left, right) => left.x - right.x);
  const clusters: ColumnCluster[] = [];
  for (const line of sorted) {
    const last = clusters.at(-1);
    if (last && line.x - last.x <= tolerance) last.members.push(line);
    else clusters.push({ x: line.x, members: [line] });
  }
  return clusters
    .map((cluster) => {
      const widths = cluster.members.map(lineWidth);
      const threshold = Math.max(median(widths) * OUTLIER_WIDTH_FACTOR, 60);
      return {
        x: median(cluster.members.map((line) => line.x)),
        members: cluster.members.filter((line) => lineWidth(line) <= threshold),
      };
    })
    .filter((cluster) => cluster.members.length >= 2)
    .sort((left, right) => left.x - right.x);
}

function splitAcrossColumns(
  lines: readonly PdfTableLine[],
  columnXs: readonly number[],
): PdfTableLine[] {
  const result: PdfTableLine[] = [];
  for (const line of lines) {
    const fragments = line.fragments;
    if (!fragments || fragments.length < 2) {
      result.push(line);
      continue;
    }
    const groups: { col: number; parts: string[]; x: number; right: number }[] = [];
    for (const fragment of fragments) {
      const col = nearestColumn(columnXs, fragment.x);
      const last = groups.at(-1);
      if (last && last.col === col) {
        last.parts.push(fragment.text);
        last.right = Math.max(last.right, fragment.right);
      } else {
        groups.push({ col, parts: [fragment.text], x: fragment.x, right: fragment.right });
      }
    }
    if (new Set(groups.map((group) => group.col)).size < 2) {
      result.push(line);
      continue;
    }
    const originKey = line.originKey ?? coordKey(line);
    for (const group of groups) {
      result.push({
        text: joinParts(group.parts),
        x: group.x,
        y: line.y,
        right: group.right,
        size: line.size,
        originKey,
      });
    }
  }
  return result;
}

function groupAtomicRows(entries: readonly TableEntry[]): AtomicRow[] {
  const sorted = [...entries].sort((left, right) => right.y - left.y || left.x - right.x);
  const rows: AtomicRow[] = [];
  for (const entry of sorted) {
    const current = rows.at(-1);
    const tolerance = Math.max(3, entry.size * ROW_TOLERANCE_RATIO);
    if (current && Math.abs(current.y - entry.y) <= tolerance) {
      current.entries.push(entry);
      current.size = Math.max(current.size, entry.size);
    } else {
      rows.push({ y: entry.y, size: entry.size, entries: [entry] });
    }
  }
  return rows;
}

function splitBands(rows: readonly AtomicRow[]): AtomicRow[][] {
  const bands: AtomicRow[][] = [];
  let current: AtomicRow[] = [];
  for (const row of rows) {
    const previous = current.at(-1);
    if (previous && previous.y - row.y > previous.size * BAND_GAP_RATIO) {
      bands.push(current);
      current = [];
    }
    current.push(row);
  }
  if (current.length > 0) bands.push(current);
  return bands;
}

function recordStarts(rows: readonly AtomicRow[], leftCol: number, width: number): number[] {
  const col0Rows = rows.filter((row) => row.entries.some((entry) => entry.col === leftCol));
  if (col0Rows.length === 0) return [];
  const gaps: number[] = [];
  for (let index = 1; index < col0Rows.length; index += 1) {
    gaps.push((col0Rows[index - 1]?.y ?? 0) - (col0Rows[index]?.y ?? 0));
  }
  const positive = gaps.filter((gap) => gap > 0);
  const minGap = positive.length === 0 ? 0 : Math.min(...positive);
  const hasLargerGap = positive.some((gap) => gap > minGap * 1.5);
  // 出现只填了单列的续行（跨页续行/折行）时，等距的小行距视为同一记录内的折行；
  // 但相邻两行都占满所有列时仍是独立记录，避免等距数据行被跨页续行拖成一条。
  const sparseContinuation = rows.some(
    (row) => new Set(row.entries.map((entry) => entry.col)).size < 2,
  );
  const distinct = (row: AtomicRow) => new Set(row.entries.map((entry) => entry.col)).size;
  const starts = [col0Rows[0]!.y];
  for (let index = 1; index < col0Rows.length; index += 1) {
    const previous = col0Rows[index - 1]!;
    const row = col0Rows[index]!;
    const gap = previous.y - row.y;
    const boundary = hasLargerGap || !sparseContinuation ? gap > minGap * 1.5 : false;
    const fullPair =
      !hasLargerGap && distinct(previous) >= width && distinct(row) >= width && gap <= minGap * 1.5;
    if (boundary || (!hasLargerGap && !sparseContinuation) || fullPair) starts.push(row.y);
  }
  return starts;
}

function buildGridRow(record: RecordBlock, columns: readonly number[], width: number): string[] {
  const row = Array.from({ length: width }, () => '');
  for (const col of columns) {
    const index = columns.indexOf(col);
    const parts = record.entries
      .filter((entry) => entry.col === col)
      .sort((left, right) => right.y - left.y || left.x - right.x)
      .map((entry) => entry.text);
    row[index] = joinParts(parts);
  }
  return row;
}

function collectSpans(
  rowIndex: number,
  entries: readonly TableEntry[],
  usedCols: readonly number[],
  columnXs: readonly number[],
  width: number,
): TableCellSpan[] {
  const spans: TableCellSpan[] = [];
  for (let gridCol = 0; gridCol < width; gridCol += 1) {
    const col = usedCols[gridCol];
    if (col === undefined) continue;
    const cell = entries.filter((entry) => entry.col === col);
    if (cell.length === 0) continue;
    let rightmost = gridCol;
    for (let next = gridCol + 1; next < width; next += 1) {
      const nextCol = usedCols[next];
      if (nextCol === undefined) break;
      if (entries.some((entry) => entry.col === nextCol)) break;
      const boundary = columnXs[nextCol];
      if (boundary !== undefined && cell.some((entry) => entry.right > boundary - 2)) {
        rightmost = next;
      } else {
        break;
      }
    }
    if (rightmost > gridCol)
      spans.push({ row: rowIndex, col: gridCol, span: rightmost - gridCol + 1 });
  }
  return spans;
}

function buildBandBlock(
  band: readonly AtomicRow[],
  columnXs: readonly number[],
  inputLines: readonly PdfTableLine[],
): LineTableBlock | null {
  // 先定位真正的表头：第一条至少填了两列（或单格横向覆盖多列）的行；紧贴它的极小行距多行段是折行表头，
  // 更靠前且只有一列内容的行是标题/正文段落，落在表外，不进入表格。
  const rowSpansColumns = (row: AtomicRow, index: number): boolean => {
    if (new Set(row.entries.map((entry) => entry.col)).size >= 2) return true;
    const entry = row.entries[0];
    const next = band[index + 1];
    if (row.entries.length !== 1 || entry === undefined || next === undefined) return false;
    if (new Set(next.entries.map((item) => item.col)).size < 2) return false;
    if (Math.abs(row.size - next.size) > Math.max(0.5, next.size * 0.08)) return false;
    if (row.y - next.y > Math.min(row.size, next.size) * 2.2) return false;
    const boundary = columnXs[entry.col + 1];
    return boundary !== undefined && entry.right > boundary - 2;
  };
  const multiIndex = band.findIndex(rowSpansColumns);
  if (multiIndex < 0) return null;
  const tightGap = (upper: AtomicRow, lower: AtomicRow): boolean =>
    upper.y - lower.y < Math.min(upper.size, lower.size) * 1.2;
  let headerStart = multiIndex;
  while (headerStart > 0 && tightGap(band[headerStart - 1]!, band[headerStart]!)) {
    headerStart -= 1;
  }
  let headerEnd = multiIndex;
  while (headerEnd + 1 < band.length && tightGap(band[headerEnd]!, band[headerEnd + 1]!)) {
    headerEnd += 1;
  }
  const headerEntries = band
    .slice(headerStart, headerEnd + 1)
    .flatMap((row) => row.entries)
    .sort((left, right) => right.y - left.y || left.x - right.x);
  const keptRows = band.slice(headerStart);
  const dataRows = band.slice(headerEnd + 1);
  if (keptRows.length < 3 || dataRows.length === 0) return null;
  const usedCols = [
    ...new Set(keptRows.flatMap((row) => row.entries.map((entry) => entry.col))),
  ].sort((left, right) => left - right);
  if (usedCols.length < 2 || usedCols.length > MAX_COLUMNS) return null;
  const multiColRows = keptRows.filter(
    (row) => new Set(row.entries.map((entry) => entry.col)).size >= 2,
  ).length;
  if (multiColRows < 3) return null;
  const allEntries = keptRows.flatMap((row) => row.entries);
  const columnAverages = usedCols.map((col) => {
    const entries = allEntries.filter((entry) => entry.col === col);
    return (
      entries.reduce((total, entry) => total + normalizeTableCellText(entry.text).length, 0) /
      entries.length
    );
  });
  // 多列长句正文：每一列的行都很长；键值/说明类表格通常有短标签列，允许长说明列。
  if (columnAverages.every((average) => average > MAX_AVERAGE_LINE_CHARS)) return null;

  const leftCol = usedCols[0]!;
  // 首个左列记录之前只有其他列内容的行（跨页表格续行）单独成记录，不并进表头；
  // 它们也不参与正文记录切分的稀疏续行判定，否则整页等距数据行会被误并成一条记录。
  const firstCol0Index = dataRows.findIndex((row) =>
    row.entries.some((entry) => entry.col === leftCol),
  );
  const dataStarts = recordStarts(dataRows, leftCol, usedCols.length);
  if (dataStarts.length === 0) return null;
  const orphanChunks: RecordBlock[] = [];
  for (const row of dataRows.slice(0, firstCol0Index)) {
    const last = orphanChunks.at(-1);
    if (last && last.startY - row.y <= row.size * RECORD_GAP_RATIO) {
      last.entries.push(...row.entries);
    } else {
      orphanChunks.push({ startY: row.y, entries: [...row.entries] });
    }
  }

  const records: RecordBlock[] = [
    ...orphanChunks.map((chunk) => ({ startY: chunk.startY, entries: [] as TableEntry[] })),
    ...dataStarts.map((startY) => ({ startY, entries: [] as TableEntry[] })),
  ].sort((left, right) => right.startY - left.startY);
  if (records.length === 0) return null;

  for (const row of dataRows) {
    for (const entry of row.entries) {
      const tolerance = Math.max(3, entry.size * ROW_TOLERANCE_RATIO);
      let target: RecordBlock | undefined;
      for (const record of records) {
        if (record.startY >= entry.y - tolerance) target = record;
      }
      target?.entries.push(entry);
    }
  }

  const width = usedCols.length;
  const headerCells = Array.from({ length: width }, () => '');
  for (const col of usedCols) {
    const index = usedCols.indexOf(col);
    const parts = headerEntries.filter((entry) => entry.col === col).map((entry) => entry.text);
    headerCells[index] = joinParts(parts);
  }
  const nonEmptyRecords = records.filter((record) => record.entries.length > 0);
  const grid = [
    headerCells,
    ...nonEmptyRecords.map((record) => buildGridRow(record, usedCols, width)),
  ];
  if (grid.length < 2) return null;
  const spans = [
    ...collectSpans(0, headerEntries, usedCols, columnXs, width),
    ...nonEmptyRecords.flatMap((record, index) =>
      collectSpans(index + 1, record.entries, usedCols, columnXs, width),
    ),
  ];

  const topRow = keptRows[0]!;
  const bottomRow = keptRows.at(-1)!;
  const bandLines = inputLines.filter((line) => {
    const top = topRow.y + Math.max(3, topRow.size * ROW_TOLERANCE_RATIO);
    const bottom = bottomRow.y - Math.max(3, bottomRow.size * ROW_TOLERANCE_RATIO);
    return line.y >= bottom && line.y <= top && usedCols.includes(nearestColumn(columnXs, line.x));
  });
  if (bandLines.length === 0) return null;
  const xs = bandLines.flatMap((line) => [line.x, line.right]);
  const ys = bandLines.map((line) => line.y);
  return {
    bbox: {
      x1: Math.min(...xs),
      y1: Math.min(...ys),
      x2: Math.max(...xs),
      y2: Math.max(...ys),
    },
    grid,
    columns: width,
    confidence: 'columns',
    covered: new Set(keptRows.flatMap((row) => row.entries.map((entry) => entry.key))),
    ...(spans.length > 0 ? { spans } : {}),
  };
}
function nearestColumn(columnXs: readonly number[], x: number): number {
  let best = 0;
  let distance = Number.POSITIVE_INFINITY;
  columnXs.forEach((center, index) => {
    const gap = Math.abs(center - x);
    if (gap < distance) {
      distance = gap;
      best = index;
    }
  });
  return best;
}

/**
 * 从页面行段中识别无规则线的列表格。识别不到时返回空数组，由调用方记 `tables=unreachable`。
 */
export function lineColumnsTable(lines: readonly PdfTableLine[]): LineTableBlock[] {
  const visible = lines.filter((line) => line.text.trim() !== '' && lineWidth(line) > 0);
  if (visible.length < 3) return [];
  const xs = visible.flatMap((line) => [line.x, line.right]);
  const contentWidth = Math.max(...xs) - Math.min(...xs);
  if (contentWidth <= 0) return [];

  const initialClusters = buildColumns(visible, contentWidth);
  if (initialClusters.length < 2 || initialClusters.length > MAX_COLUMNS) return [];
  const initialColumnXs = initialClusters.map((cluster) => cluster.x);
  const split = splitAcrossColumns(visible, initialColumnXs);
  const clusters = buildColumns(split, contentWidth);
  if (clusters.length < 2 || clusters.length > MAX_COLUMNS) return [];
  // 跨多列的合并表头本身接近满宽，会被 90% 上限滤掉；留给分带阶段按"表顶 + 同字号 + 紧邻"补回，
  // 避免把表格下方或上方的普通满宽段落误当成跨列单元格。
  const wideLines = split.filter((line) => {
    const width = lineWidth(line);
    return width > contentWidth * MAX_COLUMN_WIDTH_RATIO && width <= contentWidth * 1.05;
  });
  const columnXs = clusters.map((cluster) => cluster.x);
  const entries: TableEntry[] = [];
  clusters.forEach((cluster, col) => {
    for (const line of cluster.members) {
      entries.push({
        text: line.text,
        x: line.x,
        y: line.y,
        size: line.size,
        col,
        key: line.originKey ?? coordKey(line),
        right: line.right,
      });
    }
  });
  if (entries.length === 0) return [];
  const bands = splitBands(groupAtomicRows(entries));
  const tables: LineTableBlock[] = [];
  for (const band of bands) {
    // 与列起点偏差大且字号也不同的行是表格后的正文段落，留在表外按正文渲染。
    const typicalSize = median(band.flatMap((row) => row.entries.map((entry) => entry.size)));
    const aligned = band.filter((row) =>
      row.entries.every((entry) => {
        const center = columnXs[entry.col];
        return (
          center === undefined ||
          Math.abs(entry.x - center) <= 5 ||
          Math.abs(entry.size - typicalSize) <= 0.6
        );
      }),
    );
    const rows = [...aligned];
    const top = aligned[0];
    if (top) {
      const tolerance = Math.max(10, top.size * COLUMN_TOLERANCE_RATIO);
      const headers = wideLines
        .filter((line) => {
          if (line.y <= top.y || line.y - top.y > Math.min(line.size, top.size) * 2.2) return false;
          if (Math.abs(line.size - top.size) > Math.max(0.5, top.size * 0.08)) return false;
          const col = nearestColumn(columnXs, line.x);
          const startX = columnXs[col];
          const nextX = columnXs[col + 1];
          if (startX === undefined || nextX === undefined) return false;
          return Math.abs(line.x - startX) <= tolerance && line.right > nextX - 2;
        })
        .sort((left, right) => right.y - left.y);
      for (const line of headers) {
        const col = nearestColumn(columnXs, line.x);
        rows.unshift({
          y: line.y,
          size: line.size,
          entries: [
            {
              text: line.text,
              x: line.x,
              y: line.y,
              size: line.size,
              col,
              key: line.originKey ?? coordKey(line),
              right: line.right,
            },
          ],
        });
      }
    }
    const block = buildBandBlock(rows, columnXs, split);
    if (block) tables.push(block);
  }
  return tables;
}
