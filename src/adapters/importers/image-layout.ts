import type { CoverageCounts } from '@kernel';
import { countMarkdown } from '@kernel';
import type { OcrLine } from '@ports';
import { groupLines, median } from './pdf-layout-grid';
import type { PdfTextItem } from './pdf-layout';
import type { ReflowLine } from './pdf-reflow';
import { reflowPages } from './pdf-reflow';

export const VIRTUAL_PAGE_WIDTH = 600;
export const LOW_CONFIDENCE_THRESHOLD = 0.6;
const LOW_CONFIDENCE_SAMPLE_LIMIT = 5;
const HEADING_SCALE = 1.25;
const HEADING_MAX_CHARS = 40;
const SENTENCE_END = /[。.!！?？;；,，:：]$/u;
const PAGE_NUMBER =
  /^(?:\d{1,4}|[ivxlcdm]{1,10}|第\s*\d+\s*页(?:\s*[/／]?\s*共?\s*\d+\s*页)?|[-–—]\s*\d{1,4}\s*[-–—])$/iu;

export interface ImageLayoutPage {
  pageNumber: number;
  width: number;
  height: number;
  lines: readonly OcrLine[];
}

export interface ImageLayoutResult {
  /** 每页 `<!-- page: N -->` 锚点 + 重排正文（不含整页原图嵌入）。 */
  markdown: string;
  /** 源侧计数：字符/标题来自重排结果，图片按 1 页 = 1 张。 */
  source: CoverageCounts;
  title?: string;
  lineCount: number;
  meanConfidence: number;
  lowConfidenceCount: number;
  lowConfidenceSamples: string[];
}

function escapeOcrText(text: string): string {
  let escaped = text.replace(/([\\`*_[\]<>|~])/g, '\\$1');
  if (/^\s{0,3}#{1,6}(\s|$)/.test(escaped)) escaped = escaped.replace(/^(\s*)(#+)/, '$1\\$2');
  if (/^\s{0,3}>/.test(escaped)) escaped = escaped.replace(/^(\s*)>/, '$1\\>');
  if (/^\s{0,3}[-+]\s/.test(escaped)) escaped = escaped.replace(/^(\s*)([-+])/, '$1\\$2');
  if (/^\s{0,3}\d{1,9}[.)]\s/.test(escaped)) escaped = escaped.replace(/^(\s*\d+)([.)])/, '$1\\$2');
  return escaped;
}

function pageHeight(page: ImageLayoutPage): number {
  if (!Number.isFinite(page.width) || !Number.isFinite(page.height) || page.width <= 0) {
    return 800;
  }
  return Math.max(1, (VIRTUAL_PAGE_WIDTH * page.height) / page.width);
}

/** 归一化 OCR 行 → 600pt 虚拟版面上的 pdf 文本项（y 轴翻转成自下而上，复用 groupLines 口径）。 */
function toTextItem(line: OcrLine, height: number): PdfTextItem {
  const [x1, y1, x2, y2] = line.bbox;
  const x = x1 * VIRTUAL_PAGE_WIDTH;
  const width = Math.max(1, (x2 - x1) * VIRTUAL_PAGE_WIDTH);
  const itemHeight = Math.max(1, (y2 - y1) * height);
  return {
    text: line.text,
    x,
    y: height - y2 * height,
    width,
    height: itemHeight,
    link: null,
  };
}

function stripDecorations(pages: readonly ImageLayoutPage[]): OcrLine[][] {
  const cleaned = pages.map((page) =>
    page.lines.filter((line) => {
      const text = line.text.trim();
      return text !== '' && !PAGE_NUMBER.test(text);
    }),
  );
  if (cleaned.length < 2) return cleaned;
  const edgeCounts = new Map<string, number>();
  for (const lines of cleaned) {
    const edges = new Set<string>();
    const first = lines[0]?.text.trim();
    const last = lines.at(-1)?.text.trim();
    if (first) edges.add(first);
    if (last) edges.add(last);
    for (const text of edges) edgeCounts.set(text, (edgeCounts.get(text) ?? 0) + 1);
  }
  return cleaned.map((lines) => {
    const first = lines[0]?.text.trim();
    const last = lines.at(-1)?.text.trim();
    return lines.filter((line) => {
      const text = line.text.trim();
      if (text === first && (edgeCounts.get(text) ?? 0) >= 2) return false;
      if (text === last && (edgeCounts.get(text) ?? 0) >= 2) return false;
      return true;
    });
  });
}

function baselineSize(lines: readonly { text: string; size: number }[]): number {
  // OCR 行高逐行抖动，按字号众数聚类不可靠；取行高中位数作为正文基线更稳。
  return median(lines.map((line) => line.size));
}

function headingLevelMap(
  lines: readonly { text: string; size: number }[],
  baseline: number,
): Map<number, number> {
  const sizes = [
    ...new Set(
      lines
        .filter((line) => isHeadingCandidate(line.text, line.size, baseline))
        .map((line) => Math.round(line.size * 10) / 10),
    ),
  ].sort((left, right) => right - left);
  const levels = new Map<number, number>();
  sizes.forEach((size, index) => levels.set(size, index === 0 ? 1 : 2));
  return levels;
}

function isHeadingCandidate(text: string, size: number, baseline: number): boolean {
  const trimmed = text.trim();
  if (trimmed === '' || trimmed.length > HEADING_MAX_CHARS) return false;
  if (baseline <= 0 || size < baseline * HEADING_SCALE) return false;
  if (SENTENCE_END.test(trimmed)) return false;
  return !/^\d+$/.test(trimmed);
}

function pageReflowLines(
  page: ImageLayoutPage,
  rawLines: readonly OcrLine[],
): { lines: ReflowLine[]; firstHeading?: string } {
  const height = pageHeight(page);
  const items = rawLines.map((line) => toTextItem(line, height));
  const grouped = groupLines(items);
  const baseline = baselineSize(grouped);
  const levels = headingLevelMap(grouped, baseline);
  let firstHeading: string | undefined;
  const lines: ReflowLine[] = grouped.map((line) => {
    const sizeKey = Math.round(line.size * 10) / 10;
    const level = levels.get(sizeKey) ?? null;
    if (level !== null && firstHeading === undefined) firstHeading = line.text;
    const body = escapeOcrText(line.text);
    return {
      text: line.text,
      markdown: level === null ? body : `${'#'.repeat(level)} ${body}`,
      level,
      x: line.x,
      y: line.y,
      right: line.right,
      size: line.size,
    };
  });
  return { lines, ...(firstHeading !== undefined ? { firstHeading } : {}) };
}

/** 纯函数版面：OCR 行 → 每页页锚点 + 重排 Markdown 与源计数。 */
export function layoutImagePages(pages: readonly ImageLayoutPage[]): ImageLayoutResult {
  const cleaned = stripDecorations(pages);
  const pageMarkdowns: string[] = [];
  let title: string | undefined;
  let lineCount = 0;
  let confidenceSum = 0;
  let lowConfidenceCount = 0;
  const lowConfidenceSamples: string[] = [];

  pages.forEach((page, index) => {
    const rawLines = cleaned[index] ?? [];
    for (const line of rawLines) {
      lineCount += 1;
      confidenceSum += Math.min(1, Math.max(0, line.confidence));
      if (line.confidence < LOW_CONFIDENCE_THRESHOLD) {
        lowConfidenceCount += 1;
        if (lowConfidenceSamples.length < LOW_CONFIDENCE_SAMPLE_LIMIT) {
          lowConfidenceSamples.push(line.text.trim());
        }
      }
    }
    const built = pageReflowLines(page, rawLines);
    if (title === undefined && built.firstHeading !== undefined) title = built.firstHeading;
    pageMarkdowns.push(reflowPages([{ pageNumber: page.pageNumber, lines: built.lines }]));
  });

  const markdown = pageMarkdowns.join('\n\n');
  const source = countMarkdown(markdown);
  source.images = pages.length;
  return {
    markdown,
    source,
    ...(title !== undefined ? { title } : {}),
    lineCount,
    meanConfidence: lineCount === 0 ? 0 : confidenceSum / lineCount,
    lowConfidenceCount,
    lowConfidenceSamples,
  };
}

/** 在每页锚点后嵌入整页原图（alt 固定为“第 N 页原图”）。 */
export function embedPageImages(markdown: string, assets: readonly { name: string }[]): string {
  if (assets.length === 0) return markdown;
  return markdown
    .replace(/(^|\n)<!-- page: (\d+) -->\n*/g, (match, prefix: string, page: string) => {
      const asset = assets[Number(page) - 1];
      if (!asset) return match;
      return `${prefix}<!-- page: ${page} -->\n\n![第 ${page} 页原图](${asset.name})\n\n`;
    })
    .replace(/\n+$/, '');
}
