/**
 * PDF 行重排：PDF 文本层是一行一行抽出来的，直接每行一段会把断行固化成 H2O 式排版。
 * 这里先按内容分类（标题 / 目录 / 正文 / 列表 / 其他），再分别处理：
 * - 标题：保留字号层级，单独成块；
 * - 目录：识别点线与页码，归一为 Markdown 列表（连续目录项不插空行）；
 * - 正文：按行宽、缩进、行距和连字符判断换行是否属于同一段，合并成可自动换行的段落；
 * - 列表：归一的项目符号，续行并回同一项；
 * - 其他（页码、页眉页脚）：原样独立成块，不与正文合并。
 */

export type ReflowKind = 'heading' | 'toc' | 'paragraph' | 'list' | 'other' | 'table';

export interface ReflowLine {
  /** 纯文本，用于分类与中英文拼接判断。 */
  text: string;
  /** 已渲染行内链接/转义的 Markdown。 */
  markdown: string;
  level: number | null;
  x: number;
  y: number;
  /** 行右边缘（x + width 最大值）。 */
  right: number;
  size: number;
  table?: string;
}

export interface ReflowState {
  inToc: boolean;
}

export function createReflowState(): ReflowState {
  return { inToc: false };
}

const TOC_LEADER = /^(.{1,140}?)[\s.·…_-]{2,}\s*(\d{1,4})\s*$/u;
const TOC_NUMBERED = /^\d+(?:\.\d+)*\s+\S.{0,90}\s+\d{1,4}$/u;
const TOC_TITLE = /^(?:目\s*录|contents|table\s+of\s+contents)$/i;
const PAGE_NUMBER =
  /^(?:\d{1,4}|[ivxlcdm]{1,10}|第\s*\d+\s*页(?:\s*[/／]?\s*共?\s*\d+\s*页)?|[-–—]\s*\d{1,4}\s*[-–—])$/iu;
const BULLET = /^(?:[•·▪◦●○■□◆◇▶▸]|[-–—*])\s+(.+)$/u;
const ORDERED = /^(\d{1,3})(?:[.)]\s+|、\s*)(.+)$/u;
const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/u;

function isTocEntry(text: string, inToc: boolean): boolean {
  if (TOC_LEADER.test(text)) return true;
  if (!inToc) return false;
  return TOC_NUMBERED.test(text) || (text.length <= 90 && !/[。！？.!?]$/u.test(text));
}

function tocMarkdown(text: string): string {
  const leader = TOC_LEADER.exec(text);
  if (leader) {
    const title = (leader[1] ?? '').replace(/[\s.·…_-]+$/u, '').trim();
    const page = leader[2] ?? '';
    return title ? `- ${title} · ${page}` : `- ${text}`;
  }
  return `- ${text}`;
}

function classify(line: ReflowLine, state: ReflowState): ReflowKind {
  if (line.table !== undefined) return 'table';
  if (line.level !== null) {
    const plain = line.text.trim();
    if (TOC_TITLE.test(plain)) state.inToc = true;
    else if (state.inToc && plain.length > 0) state.inToc = false;
    return 'heading';
  }
  const text = line.text.trim();
  if (PAGE_NUMBER.test(text)) return 'other';
  if (isTocEntry(text, state.inToc)) return 'toc';
  if (state.inToc) state.inToc = false;
  if (BULLET.test(text) || ORDERED.test(text)) return 'list';
  return 'paragraph';
}

function listMarkdown(markdown: string, text: string): string {
  if (BULLET.test(text.trim())) {
    return markdown.replace(/^(?:[•·▪◦●○■□◆◇▶▸]|[-–—*])\s+/u, '- ');
  }
  return markdown.replace(/^(\d{1,3})(?:\s*[、)]\s*|[.)]\s+)/u, '$1. ');
}

function endsSentence(text: string): boolean {
  return /[。！？.!?；;：:]["'”’」』）)\]]?$/u.test(text.trim());
}

/** 拼接两段行 Markdown：CJK 之间不补空格；英文行尾连字符在接小写词时去掉。 */
function joinMarkdown(
  leftMarkdown: string,
  leftText: string,
  rightMarkdown: string,
  rightText: string,
): string {
  if (/[-‐‑–]$/u.test(leftText.trim()) && /^[a-z]/u.test(rightText.trim())) {
    return `${leftMarkdown.replace(/[-‐‑–]$/u, '')}${rightMarkdown}`;
  }
  const a = leftText.trim().slice(-1);
  const b = rightText.trim().slice(0, 1);
  return `${leftMarkdown}${CJK.test(a) || CJK.test(b) ? '' : ' '}${rightMarkdown}`;
}

export function reflowPageLines(lines: readonly ReflowLine[], state: ReflowState): string {
  // 先把行按 x 粗聚类判断是不是真多列：单列里居中的页码、缩进段落不应被当成独立一栏而打乱 y 顺序。
  const xClusters: { x: number; count: number }[] = [];
  for (const line of lines) {
    if (line.table !== undefined) continue;
    const cluster = xClusters.find((entry) => Math.abs(entry.x - line.x) <= 48);
    if (cluster) cluster.count += 1;
    else xClusters.push({ x: line.x, count: 1 });
  }
  const multiColumn = xClusters.filter((entry) => entry.count >= 2).length >= 2;
  const ordered = [...lines].sort((left, right) =>
    multiColumn && Math.abs(left.x - right.x) > 16
      ? left.x - right.x || right.y - left.y
      : right.y - left.y || left.x - right.x,
  );
  // 每列右边界取该列所有行的最大 x+width；用于判断一行是否排满（排满才可能续行）。
  const columnRights: { x: number; right: number }[] = [];
  for (const line of ordered) {
    if (line.table !== undefined) continue;
    const column = columnRights.find((entry) => Math.abs(entry.x - line.x) <= 24);
    if (column) column.right = Math.max(column.right, line.right);
    else columnRights.push({ x: line.x, right: line.right });
  }

  interface Block {
    kind: Exclude<ReflowKind, 'table'>;
    markdown: string;
    lastText: string;
    lastLine: ReflowLine;
  }

  const blocks: { kind: ReflowKind; markdown: string }[] = [];
  let current: Block | null = null;

  const columnRightOf = (line: ReflowLine): number =>
    columnRights.find((entry) => Math.abs(entry.x - line.x) <= 24)?.right ?? line.right;

  const canContinue = (prev: ReflowLine, line: ReflowLine): boolean => {
    if (Math.abs(line.x - prev.x) > Math.max(line.size * 2.5, 28)) return false;
    if (prev.y <= line.y) return false;
    if (prev.y - line.y > Math.max(prev.size, line.size) * 2.4) return false;
    // 首行缩进：下一行比上一行更靠右，通常是新段落。
    if (line.x - prev.x > line.size * 1.2) return false;
    // 上一行没有排到列右边界（短行）说明段落结束；排满时的句号仍可能是段中换行。
    const full = columnRightOf(prev) - prev.right <= Math.max(prev.size * 1.6, 14);
    if (!full) return false;
    if (endsSentence(prev.text) && line.x > prev.x + line.size * 0.5) return false;
    return true;
  };

  const flush = () => {
    if (current) {
      blocks.push({ kind: current.kind, markdown: current.markdown });
      current = null;
    }
  };

  for (const line of ordered) {
    const kind = classify(line, state);
    if (kind === 'table') {
      flush();
      blocks.push({ kind: 'table', markdown: line.table ?? '' });
      continue;
    }
    if (kind === 'heading') {
      flush();
      blocks.push({ kind: 'heading', markdown: line.markdown });
      continue;
    }
    if (kind === 'other') {
      flush();
      blocks.push({ kind: 'other', markdown: line.markdown });
      continue;
    }
    const part = kind === 'list' ? listMarkdown(line.markdown, line.text) : line.markdown;
    if (kind === 'toc') {
      flush();
      blocks.push({
        kind: 'toc',
        markdown: TOC_LEADER.test(line.text.trim()) ? tocMarkdown(line.text) : `- ${line.markdown}`,
      });
      continue;
    }
    const continues =
      kind !== 'list' &&
      current !== null &&
      (current.kind === kind || (current.kind === 'list' && kind === 'paragraph')) &&
      canContinue(current.lastLine, line);
    if (current && continues) {
      current.markdown = joinMarkdown(current.markdown, current.lastText, part, line.text);
      current.lastText = line.text;
      current.lastLine = line;
      continue;
    }
    flush();
    current = { kind, markdown: part, lastText: line.text, lastLine: line };
  }
  flush();
  return renderBlocks(blocks);
}

function renderBlocks(blocks: readonly { kind: ReflowKind; markdown: string }[]): string {
  let output = '';
  blocks.forEach((block, index) => {
    if (index === 0) {
      output = block.markdown;
      return;
    }
    const previous = blocks[index - 1];
    const compact =
      (block.kind === 'toc' && previous?.kind === 'toc') ||
      (block.kind === 'list' && previous?.kind === 'list');
    output += `${compact ? '\n' : '\n\n'}${block.markdown}`;
  });
  return output;
}
