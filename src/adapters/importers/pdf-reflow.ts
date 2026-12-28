/**
 * PDF 行重排：PDF 文本层是一行一行抽出来的，直接每行一段会把断行固化成 H2O 式排版。
 * 这里先按内容分类（标题 / 目录 / 正文 / 列表 / 其他），再分别处理：
 * - 标题：保留字号层级，单独成块；
 * - 目录：识别点线与页码，归一为 Markdown 列表（连续目录项不插空行）；
 * - 正文：按行宽、缩进、行距和连字符判断换行是否属于同一段，合并成可自动换行的段落；
 * - 列表：归一的项目符号，续行并回同一项；
 * - 其他（页码、页眉页脚）：原样独立成块，不与正文合并。
 * - 跨页：页末未闭合的正文段落下页继续时续接，页锚点以行内注释放到拼接点。
 */

import {
  canContinueAcrossPages,
  canContinueSamePage,
  endsSentence,
  isRelaxedRightEdgeGap,
} from './pdf-paragraph';

export type ReflowKind = 'heading' | 'code' | 'toc' | 'paragraph' | 'list' | 'other' | 'table';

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
  /** 已格式化好的围栏代码块 Markdown；不参与段落续接，也不走列表/目录正则。 */
  codeBlock?: string;
  /** 跨页重复出现的页眉/页脚：照旧输出，但归为 other 且不参与段落续接。 */
  pageDecoration?: boolean;
}

export interface OpenParagraph {
  markdown: string;
  lastText: string;
  lastLine: ReflowLine;
  /** 页末最后一行的栏目右边界，跨页续接时用于右缘判定。 */
  columnRight: number;
}

export interface ReflowState {
  inToc: boolean;
  /** 跨页保留的未闭合段落（仅 paragraph 类）；页末暂存，下一页首个内容行决定续接或另起段。 */
  openParagraph: OpenParagraph | null;
}

export function createReflowState(): ReflowState {
  return { inToc: false, openParagraph: null };
}

export interface ReflowPage {
  pageNumber: number;
  lines: readonly ReflowLine[];
}

const TOC_LEADER = /^(.{1,140}?)[\s.·…_-]{2,}\s*(\d{1,4})\s*$/u;
const TOC_NUMBERED = /^\d+(?:\.\d+)*\s+\S.{0,90}\s+\d{1,4}$/u;
const TOC_TITLE = /^(?:目\s*录|contents|table\s+of\s+contents)$/i;
const PAGE_NUMBER =
  /^(?:\d{1,4}|[ivxlcdm]{1,10}|第\s*\d+\s*页(?:\s*[/／]?\s*共?\s*\d+\s*页)?|[-–—]\s*\d{1,4}\s*[-–—])$/iu;
const BULLET = /^(?:[•·▪◦●○■□◆◇▶▸]\s*|[-–—*]\s+)(.+)$/u;
const ORDERED = /^(\d{1,3})(?:[.)](?!\d)\s*|、\s*)(.+)$/u;
const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/u;

/**
 * 逐字排版的中文 PDF 会把字间空格抽进文本；目录、页码、列表与句末判断前先压掉
 * 紧邻中日韩字符的空白，保留英文单词之间的空格，且输出仍用原文。
 */
export function compactClassificationText(text: string): string {
  return text.trim().replace(/\s+/gu, (space: string, offset: number, whole: string) => {
    const previous = whole[offset - 1] ?? '';
    const next = whole[offset + space.length] ?? '';
    return CJK.test(previous) || CJK.test(next) ? '' : ' ';
  });
}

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
  if (line.pageDecoration) return 'other';
  if (line.table !== undefined) return 'table';
  if (line.codeBlock !== undefined) return 'code';
  if (line.level !== null) {
    const plain = compactClassificationText(line.text);
    if (TOC_TITLE.test(plain)) state.inToc = true;
    else if (state.inToc && plain.length > 0) state.inToc = false;
    return 'heading';
  }
  const text = compactClassificationText(line.text);
  if (PAGE_NUMBER.test(text)) return 'other';
  if (isTocEntry(text, state.inToc)) return 'toc';
  if (state.inToc) state.inToc = false;
  if (BULLET.test(text) || ORDERED.test(text)) return 'list';
  return 'paragraph';
}

function listMarkdown(markdown: string, text: string): string {
  const compact = compactClassificationText(text);
  if (BULLET.test(compact)) {
    return markdown.replace(/^(?:[•·▪◦●○■□◆◇▶▸]\s*|[-–—*]\s+)/u, '- ');
  }
  return markdown.replace(/^(\d{1,3})(?:\s*[、)]\s*|[.)]\s+)/u, '$1. ');
}

/**
 * 拼接两段行 Markdown：CJK 之间不补空格；英文行尾连字符在接小写词时去掉。
 * 本次新放开的合并（右缘容差放宽或跨页续接）传 keepHyphen=true，原样保留连字符，确保只增减空白。
 */
function joinMarkdown(
  leftMarkdown: string,
  leftText: string,
  rightMarkdown: string,
  rightText: string,
  keepHyphen: boolean,
): string {
  const leftTrimmed = leftText.trim();
  if (/[-‐‑–]$/u.test(leftTrimmed) && /^[a-z]/u.test(rightText.trim())) {
    if (keepHyphen) return `${leftMarkdown}${rightMarkdown}`;
    return `${leftMarkdown.replace(/[-‐‑–]$/u, '')}${rightMarkdown}`;
  }
  const a = leftTrimmed.slice(-1);
  const b = rightText.trim().slice(0, 1);
  return `${leftMarkdown}${CJK.test(a) || CJK.test(b) ? '' : ' '}${rightMarkdown}`;
}

interface PageColumns {
  ordered: ReflowLine[];
  columnRightOf: (line: ReflowLine) => number;
}

/** 多栏正文的单栏宽度应占内容宽度的 20%～75%；全宽正文段落不算独立一栏。 */
const MULTI_COLUMN_MIN_WIDTH_RATIO = 0.2;
const MULTI_COLUMN_MAX_WIDTH_RATIO = 0.75;

function layoutPageLines(lines: readonly ReflowLine[]): PageColumns {
  // 先把行按 x 粗聚类判断是不是真多列：单列里居中的页码、缩进段落、窄表格列
  // 与全宽正文段落都不应被当成独立一栏而打乱 y 顺序（表格行按 y 保持行优先）。
  const bodyLines = lines.filter((line) => line.table === undefined);
  const contentWidth =
    bodyLines.length === 0
      ? 0
      : Math.max(...bodyLines.map((line) => line.right)) -
        Math.min(...bodyLines.map((line) => line.x));
  const columnLines = bodyLines.filter(
    (line) => line.level === null && line.codeBlock === undefined,
  );
  const xClusters: { x: number; count: number; maxWidth: number }[] = [];
  for (const line of columnLines) {
    const width = Math.abs(line.right - line.x);
    const cluster = xClusters.find((entry) => Math.abs(entry.x - line.x) <= 48);
    if (cluster) {
      cluster.count += 1;
      cluster.maxWidth = Math.max(cluster.maxWidth, width);
    } else {
      xClusters.push({ x: line.x, count: 1, maxWidth: width });
    }
  }
  const multiColumn =
    xClusters.filter(
      (entry) =>
        entry.count >= 2 &&
        entry.maxWidth >= contentWidth * MULTI_COLUMN_MIN_WIDTH_RATIO &&
        entry.maxWidth <= contentWidth * MULTI_COLUMN_MAX_WIDTH_RATIO,
    ).length >= 2;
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
  return {
    ordered,
    columnRightOf: (line) =>
      columnRights.find((entry) => Math.abs(entry.x - line.x) <= 24)?.right ?? line.right,
  };
}

interface RenderBlock {
  kind: ReflowKind | 'marker';
  markdown: string;
}

interface ActiveBlock {
  kind: 'paragraph' | 'list';
  markdown: string;
  lastText: string;
  lastLine: ReflowLine;
}

interface SequenceOptions {
  markers: boolean;
  holdTrailing: boolean;
}

function reflowSequence(
  pages: readonly ReflowPage[],
  state: ReflowState,
  options: SequenceOptions,
): string {
  const blocks: RenderBlock[] = [];

  for (const page of pages) {
    const marker = options.markers ? `<!-- page: ${page.pageNumber} -->` : '';
    const { ordered, columnRightOf } = layoutPageLines(page.lines);
    const pageBlocks: RenderBlock[] = [];
    const preMarkerBlocks: RenderBlock[] = [];
    let leadingOther: RenderBlock[] = [];
    let current: ActiveBlock | null = null;
    let decided = state.openParagraph === null;
    let continuedFromCarry = false;

    const flush = () => {
      if (!current) return;
      pageBlocks.push({ kind: current.kind, markdown: current.markdown });
      current = null;
    };

    const emitLeadingOther = () => {
      if (leadingOther.length === 0) return;
      pageBlocks.push(...leadingOther);
      leadingOther = [];
    };

    const releaseCarry = () => {
      if (state.openParagraph) {
        preMarkerBlocks.push({ kind: 'paragraph', markdown: state.openParagraph.markdown });
      }
      state.openParagraph = null;
      decided = true;
    };

    for (const line of ordered) {
      const kind = classify(line, state);
      if (kind === 'other' && !decided && current === null) {
        // 跨页续接待定：页首页眉/页码先缓存，决定后按原文本输出，不阻断续接。
        leadingOther.push({ kind: 'other', markdown: line.markdown });
        continue;
      }
      if (kind === 'table') {
        releaseCarry();
        emitLeadingOther();
        flush();
        pageBlocks.push({ kind: 'table', markdown: line.table ?? '' });
        continue;
      }
      if (kind === 'heading') {
        releaseCarry();
        emitLeadingOther();
        flush();
        pageBlocks.push({ kind: 'heading', markdown: line.markdown });
        continue;
      }
      if (kind === 'code') {
        releaseCarry();
        emitLeadingOther();
        flush();
        pageBlocks.push({ kind: 'code', markdown: line.codeBlock ?? '' });
        continue;
      }
      if (kind === 'other') {
        releaseCarry();
        emitLeadingOther();
        flush();
        pageBlocks.push({ kind: 'other', markdown: line.markdown });
        continue;
      }
      if (kind === 'toc') {
        releaseCarry();
        emitLeadingOther();
        flush();
        pageBlocks.push({
          kind: 'toc',
          markdown: TOC_LEADER.test(line.text.trim())
            ? tocMarkdown(line.text)
            : `- ${line.markdown}`,
        });
        continue;
      }
      if (kind === 'list') {
        releaseCarry();
        emitLeadingOther();
        flush();
        current = {
          kind: 'list',
          markdown: listMarkdown(line.markdown, line.text),
          lastText: line.text,
          lastLine: line,
        };
        continue;
      }
      if (!decided) {
        const carry = state.openParagraph;
        if (carry && canContinueAcrossPages(carry.lastLine, line, carry.columnRight)) {
          decided = true;
          continuedFromCarry = true;
          state.openParagraph = null;
          emitLeadingOther();
          current = {
            kind: 'paragraph',
            markdown: carry.markdown,
            lastText: carry.lastText,
            lastLine: carry.lastLine,
          };
          current.markdown = joinMarkdown(
            current.markdown,
            current.lastText,
            `${marker}${line.markdown}`,
            line.text,
            true,
          );
          current.lastText = line.text;
          current.lastLine = line;
          continue;
        }
        releaseCarry();
        emitLeadingOther();
      }
      const columnRight = current ? columnRightOf(current.lastLine) : 0;
      const continues =
        current !== null && canContinueSamePage(current.lastLine, line, columnRight);
      if (current && continues) {
        current.markdown = joinMarkdown(
          current.markdown,
          current.lastText,
          line.markdown,
          line.text,
          isRelaxedRightEdgeGap(current.lastLine, columnRight),
        );
        current.lastText = line.text;
        current.lastLine = line;
        continue;
      }
      flush();
      current = { kind: 'paragraph', markdown: line.markdown, lastText: line.text, lastLine: line };
    }

    if (!decided) {
      releaseCarry();
      emitLeadingOther();
    }

    if (current) {
      if (options.holdTrailing && current.kind === 'paragraph' && !endsSentence(current.lastText)) {
        state.openParagraph = {
          markdown: current.markdown,
          lastText: current.lastText,
          lastLine: current.lastLine,
          columnRight: columnRightOf(current.lastLine),
        };
      } else {
        pageBlocks.push({ kind: current.kind, markdown: current.markdown });
      }
      current = null;
    }

    blocks.push(...preMarkerBlocks);
    if (!continuedFromCarry && options.markers) {
      blocks.push({ kind: 'marker', markdown: marker });
    }
    blocks.push(...pageBlocks);
  }

  if (state.openParagraph) {
    blocks.push({ kind: 'paragraph', markdown: state.openParagraph.markdown });
    state.openParagraph = null;
  }
  return renderBlocks(blocks);
}

export function reflowPageLines(lines: readonly ReflowLine[], state: ReflowState): string {
  return reflowSequence([{ pageNumber: 0, lines }], state, { markers: false, holdTrailing: false });
}

/**
 * 多页重排：跨页续接未闭合的 paragraph，页锚点以行内注释留在拼接点；
 * 未发生续接的页保持独立 `<!-- page: N -->` 行。
 */
export function reflowPages(pages: readonly ReflowPage[]): string {
  return reflowSequence(pages, createReflowState(), { markers: true, holdTrailing: true });
}

function renderBlocks(blocks: readonly RenderBlock[]): string {
  let output = '';
  blocks.forEach((block, index) => {
    if (index === 0) {
      output = block.markdown;
      return;
    }
    const previous = blocks[index - 1];
    if (previous?.kind === 'marker') {
      output += `\n${block.markdown}`;
      return;
    }
    const compact =
      (block.kind === 'toc' && previous?.kind === 'toc') ||
      (block.kind === 'list' && previous?.kind === 'list');
    output += `${compact ? '\n' : '\n\n'}${block.markdown}`;
  });
  return output;
}
