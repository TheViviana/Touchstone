/**
 * PDF 代码块识别：等宽字形的逐字符前进宽度集中在字号的 0.45～0.65 倍，
 * 结合字号小于正文基线、连续同栏且行距紧凑，把连续 ≥2 行代码还原为围栏代码块。
 * 纯函数、零 IO；仅由 `pdf-layout` 在生成重排行数据前调用。
 */

export interface CodeTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontName?: string;
  fontFamily?: string;
}

export interface CodeLineInput {
  text: string;
  x: number;
  y: number;
  right: number;
  size: number;
  items: readonly CodeTextItem[];
}

export interface CodeBlock {
  /** 起始/结束行在传入数组中的下标（含端点）。 */
  startIndex: number;
  endIndex: number;
  left: number;
  x: number;
  y: number;
  right: number;
  size: number;
  code: string;
}

const MONO_ADVANCE_MIN = 0.45;
const MONO_ADVANCE_MAX = 0.65;
const MONO_ASCII_SHARE = 0.7;
const CODE_MAX_BASELINE_RATIO = 0.95;
const CODE_LINE_GAP_RATIO = 2.2;
const INDENT_JUMP_RATIO = 2.5;
const INDENT_SPAN_RATIO = 10;
const INDENT_STEP_RATIO = 0.6;
const CODE_PUNCTUATION = /[{}[\]()<>;=:"'\\/_#`]/;
const CODE_ASCII_SHARE = 0.6;

function asciiShare(line: CodeLineInput): { ascii: number; mono: number; share: number } {
  let ascii = 0;
  let mono = 0;
  let nonSpace = 0;
  for (const item of line.items) {
    nonSpace += item.text.replace(/\s+/gu, '').length;
    const chars = [...item.text].filter((char) => char >= '!' && char <= '~').length;
    if (chars === 0) continue;
    ascii += chars;
    if (item.text.length > 0 && item.height > 0) {
      const ratio = item.width / (item.text.length * item.height);
      if (ratio >= MONO_ADVANCE_MIN && ratio <= MONO_ADVANCE_MAX) mono += chars;
    }
  }
  return { ascii, mono, share: nonSpace === 0 ? 0 : ascii / nonSpace };
}

/** 单行等宽证据：行首为 ASCII、ASCII 字符的等宽前进宽度占比达标，且不是以中文为主体的正文行。 */
export function isCodeLikeLine(line: CodeLineInput): boolean {
  const text = line.text.trim();
  if (text === '' || !/^[\x21-\x7E]/.test(text)) return false;
  const { ascii, mono, share } = asciiShare(line);
  if (ascii === 0 || mono / ascii < MONO_ASCII_SHARE) return false;
  return share >= CODE_ASCII_SHARE || CODE_PUNCTUATION.test(text);
}

/** 围栏长度取代码内最长连续反引号 +1，至少三个，避免代码内反引号提前闭合。 */
export function fenceCodeBlock(code: string): string {
  const runs = code.match(/`+/gu) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}\n${code}\n${fence}`;
}

function blockCode(
  lines: readonly CodeLineInput[],
  start: number,
  end: number,
  left: number,
): string {
  return lines
    .slice(start, end + 1)
    .map((line) => {
      const indent = Math.max(
        0,
        Math.round((line.x - left) / Math.max(1, line.size * INDENT_STEP_RATIO)),
      );
      return `${' '.repeat(indent)}${line.text.trim()}`;
    })
    .join('\n');
}

/**
 * 把页面行经 eligible 过滤后识别代码块，返回「原始行下标 → { block, start }」。
 * 起始行输出一个围栏代码块条目，块内其余行跳过；非代码行不在 Map 中。
 */
export function locateCodeBlocks<T extends CodeLineInput>(
  lines: readonly T[],
  baseline: number,
  eligible: (line: T) => boolean,
): Map<number, { block: CodeBlock; start: boolean }> {
  const candidates = lines
    .map((line, index) => ({ line, index }))
    .filter((entry) => eligible(entry.line));
  const blocks = detectCodeBlocks(
    candidates.map((entry) => entry.line),
    baseline,
  );
  const located = new Map<number, { block: CodeBlock; start: boolean }>();
  for (const block of blocks) {
    for (let offset = block.startIndex; offset <= block.endIndex; offset += 1) {
      located.set(candidates[offset]!.index, {
        block,
        start: offset === block.startIndex,
      });
    }
  }
  return located;
}

/**
 * 在页面行（阅读顺序）中识别连续代码块。
 * 行条件：等宽证据成立、字号不超过正文基线 95%、与上一行字号差 ≤0.6、纵向间距 ≤2.2 字号、
 * 左边缘缩进跳变 ≤2.5 字号、整块缩进跨度 ≤10 字号（避免把并排两栏拼成一块）。
 */
export function detectCodeBlocks(lines: readonly CodeLineInput[], baseline: number): CodeBlock[] {
  const blocks: CodeBlock[] = [];
  const eligible = (line: CodeLineInput) =>
    isCodeLikeLine(line) && line.size <= baseline * CODE_MAX_BASELINE_RATIO;
  let index = 0;
  while (index < lines.length) {
    const first = lines[index]!;
    if (!eligible(first)) {
      index += 1;
      continue;
    }
    let end = index;
    let left = first.x;
    let rightEdge = first.x;
    while (end + 1 < lines.length) {
      const previous = lines[end]!;
      const next = lines[end + 1]!;
      if (!eligible(next)) break;
      const gap = previous.y - next.y;
      if (gap <= 0.5 || gap > Math.max(previous.size, next.size) * CODE_LINE_GAP_RATIO) break;
      if (Math.abs(next.size - previous.size) > 0.6) break;
      if (Math.abs(next.x - previous.x) > next.size * INDENT_JUMP_RATIO) break;
      const nextLeft = Math.min(left, next.x);
      const nextRightEdge = Math.max(rightEdge, next.x);
      if (nextRightEdge - nextLeft > next.size * INDENT_SPAN_RATIO) break;
      left = nextLeft;
      rightEdge = nextRightEdge;
      end += 1;
    }
    if (end > index) {
      const members = lines.slice(index, end + 1);
      blocks.push({
        startIndex: index,
        endIndex: end,
        left,
        x: left,
        y: first.y,
        right: Math.max(...members.map((line) => line.right)),
        size: first.size,
        code: blockCode(lines, index, end, left),
      });
    }
    index = end + 1;
  }
  return blocks;
}
