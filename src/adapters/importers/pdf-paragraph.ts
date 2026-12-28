/**
 * PDF 段落续接与页眉页脚识别：从行重排中拆出的段落几何规则与跨页装饰检测，
 * 供 `pdf-reflow` / `pdf-layout` 共用，避免 `pdf-layout.ts` 触及单文件 600 行上限。
 */

export interface ParagraphLine {
  text: string;
  x: number;
  y: number;
  right: number;
  size: number;
}

export interface DecorationCandidate {
  text: string;
  y: number;
}

/**
 * 非两端对齐排版的右缘容差：取栏目宽度的 15%。
 * 样本（120 页逐字排版中文技术书）中被误切的折行行对右缘缺口集中在 1.6～6.0 个字号；
 * 508pt 栏目按 15% 约 76pt，可覆盖这类参差。窄栏由 1.6 字号下限兜底，避免整栏短行被误并。
 * 这是按非两端对齐排版的右缘参差比例确定的通用上界，不是针对单文档调参。
 */
export const RIGHT_EDGE_TOLERANCE_RATIO = 0.15;
const LEGACY_RIGHT_EDGE_MIN_TOLERANCE = 14;
const RIGHT_EDGE_MIN_SIZE_RATIO = 1.6;
const LEFT_EDGE_SHIFT_RATIO = 2.5;
const LEFT_EDGE_SHIFT_MIN = 28;
const FIRST_LINE_INDENT_RATIO = 1.2;
const LINE_SPACING_RATIO = 2.4;
const SENTENCE_INDENT_RATIO = 0.5;
const CROSS_PAGE_SIZE_TOLERANCE_RATIO = 0.1;
const CROSS_PAGE_SIZE_TOLERANCE_MIN = 0.5;
const PAGE_DECORATION_MIN_PAGES = 3;
const PAGE_DECORATION_Y_TOLERANCE = 2;
const PAGE_DECORATION_MAX_CHARS = 60;

/**
 * 段落闭合判定：先压缩空白兼容逐字排版（`。 」`），再把句末收紧为
 * `。！？.!?`（可带后引号/后括号）；冒号、分号表示话未说完，不阻断跨页或续行。
 */
export function endsSentence(text: string): boolean {
  const compact = text.replace(/\s+/gu, '');
  return /[。！？.!?]["'”’」』）)\]]*$/u.test(compact);
}

/** 上一行是否排到栏目右边界（非两端对齐时允许 15% 栏目宽度的行尾参差）。 */
export function isLineFull(prev: ParagraphLine, columnRight: number): boolean {
  const columnWidth = columnRight - prev.x;
  const tolerance = Math.max(
    prev.size * RIGHT_EDGE_MIN_SIZE_RATIO,
    columnWidth * RIGHT_EDGE_TOLERANCE_RATIO,
  );
  return columnRight - prev.right <= tolerance;
}

/**
 * 本次放宽右缘容差后才会接受的折行（旧规则 14pt 下限会判为未排满）。
 * 新合并路径据此保留行尾连字符，避免合并时删掉非空白字符。
 */
export function isRelaxedRightEdgeGap(prev: ParagraphLine, columnRight: number): boolean {
  const legacyTolerance = Math.max(
    prev.size * RIGHT_EDGE_MIN_SIZE_RATIO,
    LEGACY_RIGHT_EDGE_MIN_TOLERANCE,
  );
  return columnRight - prev.right > legacyTolerance;
}

/** 同页续行几何判定：左边缘、行距、首行缩进、页末排满与句末缩进。 */
export function canContinueSamePage(
  prev: ParagraphLine,
  line: ParagraphLine,
  columnRight: number,
): boolean {
  if (
    Math.abs(line.x - prev.x) > Math.max(line.size * LEFT_EDGE_SHIFT_RATIO, LEFT_EDGE_SHIFT_MIN)
  ) {
    return false;
  }
  if (prev.y <= line.y) return false;
  if (prev.y - line.y > Math.max(prev.size, line.size) * LINE_SPACING_RATIO) return false;
  // 首行缩进：下一行比上一行更靠右，通常是新段落。
  if (line.x - prev.x > line.size * FIRST_LINE_INDENT_RATIO) return false;
  // 上一行没有排到列右边界（短行）说明段落结束；排满时的句号仍可能是段中换行。
  if (!isLineFull(prev, columnRight)) return false;
  if (endsSentence(prev.text) && line.x > prev.x + line.size * SENTENCE_INDENT_RATIO) return false;
  return true;
}

/** 跨页续接：左边缘与字号一致、上一页末行排满；不比较 y 与行距。 */
export function canContinueAcrossPages(
  prev: ParagraphLine,
  line: ParagraphLine,
  prevColumnRight: number,
): boolean {
  if (
    Math.abs(prev.size - line.size) >
    Math.max(prev.size * CROSS_PAGE_SIZE_TOLERANCE_RATIO, CROSS_PAGE_SIZE_TOLERANCE_MIN)
  ) {
    return false;
  }
  if (
    Math.abs(line.x - prev.x) > Math.max(line.size * LEFT_EDGE_SHIFT_RATIO, LEFT_EDGE_SHIFT_MIN)
  ) {
    return false;
  }
  if (line.x - prev.x > line.size * FIRST_LINE_INDENT_RATIO) return false;
  return isLineFull(prev, prevColumnRight);
}

/** 页眉页脚文本归一：压缩空白并把数字统一为 #，让「第 1 页」「第 2 页」落入同一个键。 */
export function normalizeDecorationText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim().replace(/\d+/gu, '#');
}

/**
 * 识别页眉页脚：归一文本相同、纵向位置 ±2pt 内、至少出现在 3 个不同页、且不超过 60 字符的行。
 * 返回原候选对象集合；调用方据此把对应行标为 pageDecoration（照旧输出，但不参与续接）。
 */
export function detectPageDecorations(
  pages: readonly (readonly DecorationCandidate[])[],
): Set<DecorationCandidate> {
  const buckets = new Map<string, { line: DecorationCandidate; page: number }[]>();
  pages.forEach((lines, page) => {
    for (const line of lines) {
      const normalized = normalizeDecorationText(line.text);
      if (normalized === '' || normalized.length > PAGE_DECORATION_MAX_CHARS) continue;
      const entries = buckets.get(normalized) ?? [];
      entries.push({ line, page });
      buckets.set(normalized, entries);
    }
  });
  const decorations = new Set<DecorationCandidate>();
  for (const entries of buckets.values()) {
    if (entries.length < PAGE_DECORATION_MIN_PAGES) continue;
    for (const anchor of entries) {
      const nearby = entries.filter(
        (entry) => Math.abs(entry.line.y - anchor.line.y) <= PAGE_DECORATION_Y_TOLERANCE,
      );
      if (new Set(nearby.map((entry) => entry.page)).size < PAGE_DECORATION_MIN_PAGES) continue;
      for (const entry of nearby) decorations.add(entry.line);
    }
  }
  return decorations;
}
