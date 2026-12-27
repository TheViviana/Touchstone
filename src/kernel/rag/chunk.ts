import { chunkIdFor, fnv1a64 } from './hash';
import { DEFAULT_CHUNK_OPTIONS } from './types';
import type { ChunkInput, ChunkOptions, RagChunk } from './types';

interface Block {
  text: string;
  start: number;
  end: number;
  /** 代码块 / 表格 / 脚注：不得在切块时切断（超长也不切）。 */
  protected: boolean;
}

interface Section {
  title: string;
  start: number;
  end: number;
  blocks: Block[];
}

const HEADING = /^(#{1,6})\s+(.*)$/;
const FENCE = /^\s*(?:```|~~~)/;
const TABLE = /^\s*\|/;
const TABLE_SEP = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/;
const FOOTNOTE = /^\[\^[^\]]+\]:/;

/** 把正文切成带偏移的行（保留行尾换行前的文本与行尾位置）。 */
function linesWithOffsets(text: string): Array<{ line: string; start: number; end: number }> {
  const lines: Array<{ line: string; start: number; end: number }> = [];
  let cursor = 0;
  for (const raw of text.split('\n')) {
    const start = cursor;
    const end = start + raw.length;
    lines.push({ line: raw, start, end });
    cursor = end + 1;
  }
  return lines;
}

function trimBlock(text: string, start: number, end: number): Block | null {
  const leading = text.length - text.trimStart().length;
  const trimmed = text.trim();
  if (trimmed === '') return null;
  return { text: trimmed, start: start + leading, end, protected: false };
}

/** 从一行开始找出受保护块（代码围栏 / 表格 / 脚注定义）的结束行下标。 */
function protectedEnd(lines: Array<{ line: string }>, index: number): number | null {
  const current = lines[index]!.line;
  if (FENCE.test(current)) {
    const fence = current.trimStart().startsWith('~~~') ? '~~~' : '```';
    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      if (lines[cursor]!.line.trimStart().startsWith(fence)) return cursor;
    }
    return lines.length - 1;
  }
  if (TABLE.test(current)) {
    const next = lines[index + 1]?.line ?? '';
    const looksTable = TABLE_SEP.test(next) || TABLE.test(next);
    if (!looksTable) return null;
    let cursor = index + 1;
    while (cursor + 1 < lines.length && TABLE.test(lines[cursor + 1]!.line)) cursor += 1;
    return cursor;
  }
  if (FOOTNOTE.test(current)) {
    let cursor = index;
    while (cursor + 1 < lines.length) {
      const next = lines[cursor + 1]!.line;
      if (next.trim() === '' || /^\s{2,}\S/.test(next)) {
        cursor += 1;
        continue;
      }
      break;
    }
    return cursor;
  }
  return null;
}

function parseSections(text: string, sectionMaxChars: number): Section[] {
  const lines = linesWithOffsets(text);
  const sections: Section[] = [];
  const headings: Array<{ depth: number; title: string }> = [];
  let current: Section = { title: '', start: 0, end: text.length, blocks: [] };
  let pendingStart: number | null = null;
  let pendingLines: Array<{ line: string; start: number; end: number }> = [];

  const flushParagraph = (): void => {
    if (pendingLines.length === 0) return;
    const first = pendingLines[0]!;
    const last = pendingLines[pendingLines.length - 1]!;
    const raw = text.slice(first.start, last.end);
    const block = trimBlock(raw, first.start, last.end);
    if (block) current.blocks.push(block);
    pendingLines = [];
    pendingStart = null;
  };
  const closeSection = (end: number): void => {
    flushParagraph();
    current.end = end;
    if (current.blocks.length > 0 || current.title !== '') sections.push(current);
  };
  const titleOf = (fallback: string): string => {
    const path = headings
      .filter((item) => item.title !== '')
      .map((item) => item.title)
      .join(' / ');
    const title = path || fallback;
    return title.length > sectionMaxChars ? title.slice(0, sectionMaxChars) : title;
  };

  let index = 0;
  while (index < lines.length) {
    const entry = lines[index]!;
    const heading = HEADING.exec(entry.line);
    if (heading && !FENCE.test(entry.line)) {
      closeSection(entry.start - 1 < 0 ? 0 : entry.start);
      current = { title: '', start: entry.end + 1, end: text.length, blocks: [] };
      const depth = heading[1]!.length;
      while (headings.length > 0 && headings[headings.length - 1]!.depth >= depth) headings.pop();
      headings.push({ depth, title: heading[2]!.trim() });
      current.title = titleOf('未分节');
      index += 1;
      continue;
    }
    if (entry.line.trim() === '') {
      flushParagraph();
      index += 1;
      continue;
    }
    const protectedTo = protectedEnd(lines, index);
    if (protectedTo !== null) {
      flushParagraph();
      const last = lines[protectedTo]!;
      const raw = text.slice(entry.start, last.end);
      if (raw.trim() !== '') {
        current.blocks.push({
          text: raw.trim(),
          start: entry.start,
          end: last.end,
          protected: true,
        });
      }
      index = protectedTo + 1;
      continue;
    }
    if (pendingStart === null) pendingStart = entry.start;
    pendingLines.push(entry);
    index += 1;
  }
  closeSection(text.length);
  if (sections.length === 0) {
    const block = trimBlock(text, 0, text.length);
    if (block) sections.push({ title: '未分节', start: 0, end: text.length, blocks: [block] });
  }
  // 无标题文档：把起始节标题补成统一口径，避免空 section。
  for (const section of sections) {
    if (section.title === '') section.title = '未分节';
  }
  return sections;
}

interface FallbackBlock extends Block {
  section: string;
}

/**
 * 整篇文档解析后没有任何正文块时的回退（纯标题文档、标题+链接目录等）：
 * 把非空行（含标题行本身）按段落分组，保留原文偏移与当前标题路径，确定性产出块。
 */
function fallbackBlocks(text: string, options: ChunkOptions): FallbackBlock[] {
  const lines = linesWithOffsets(text);
  // 短文档（如只有标题/链接的目录）整篇就是标题清单，保留完整上下文为一个块，
  // 避免被拆成大量孤立标题行导致语义被稀释；超长时再按段落/行分组。
  if (text.trim().length <= options.maxChars * 4) {
    const block = trimBlock(text, 0, text.length);
    if (block) {
      const firstHeading = lines
        .map((entry) => HEADING.exec(entry.line))
        .find((match): match is RegExpExecArray => match !== null && !FENCE.test(match[0]));
      const rawSection = firstHeading?.[2]?.trim() || '未分节';
      const section =
        rawSection.length > options.sectionMaxChars
          ? rawSection.slice(0, options.sectionMaxChars)
          : rawSection;
      return [{ ...block, section }];
    }
  }
  const headings: Array<{ depth: number; title: string }> = [];
  const rawBlocks: FallbackBlock[] = [];
  let pending: Array<{ line: string; start: number; end: number }> = [];
  const sectionTitle = (): string => {
    const path = headings
      .filter((item) => item.title !== '')
      .map((item) => item.title)
      .join(' / ');
    const title = path || '未分节';
    return title.length > options.sectionMaxChars ? title.slice(0, options.sectionMaxChars) : title;
  };
  const flush = (): void => {
    if (pending.length === 0) return;
    const first = pending[0]!;
    const last = pending[pending.length - 1]!;
    const block = trimBlock(text.slice(first.start, last.end), first.start, last.end);
    if (block) rawBlocks.push({ ...block, section: sectionTitle() });
    pending = [];
  };
  for (const entry of lines) {
    if (entry.line.trim() === '') {
      flush();
      continue;
    }
    const heading = HEADING.exec(entry.line);
    if (heading && !FENCE.test(entry.line)) {
      const depth = heading[1]!.length;
      while (headings.length > 0 && headings[headings.length - 1]!.depth >= depth) headings.pop();
      headings.push({ depth, title: heading[2]!.trim() });
    }
    pending.push(entry);
  }
  flush();
  const blocks: FallbackBlock[] = [];
  for (const raw of rawBlocks) {
    for (const piece of splitLongBlock(raw, options.maxChars)) {
      blocks.push({ ...piece, section: raw.section });
    }
  }
  if (blocks.length === 0) {
    const block = trimBlock(text, 0, text.length);
    if (block) blocks.push({ ...block, section: '未分节' });
  }
  return blocks;
}

/** 把超长的普通段落按句末标点/换行切成不超过 maxChars 的片段；不用于受保护块。 */
function splitLongBlock(block: Block, maxChars: number): Block[] {
  if (block.protected || block.text.length <= maxChars) return [block];
  const pieces: Block[] = [];
  const text = block.text;
  let offset = 0;
  while (offset < text.length) {
    let end = Math.min(offset + maxChars, text.length);
    if (end < text.length) {
      const window = text.slice(offset, end);
      const cut = Math.max(
        window.lastIndexOf('。'),
        window.lastIndexOf('！'),
        window.lastIndexOf('？'),
        window.lastIndexOf('；'),
        window.lastIndexOf('\n'),
        window.lastIndexOf('. '),
        window.lastIndexOf('! '),
        window.lastIndexOf('? '),
      );
      if (cut > maxChars * 0.4) end = offset + cut + 1;
    }
    const piece = text.slice(offset, end).trim();
    if (piece !== '') {
      pieces.push({
        text: piece,
        start: block.start + offset,
        end: block.start + end,
        protected: false,
      });
    }
    offset = end;
  }
  return pieces;
}

function joinChunkText(parts: string[]): string {
  return parts.filter((part) => part !== '').join('\n\n');
}

function buildSectionChunks(section: Section, options: ChunkOptions): Block[] {
  const chunks: Block[] = [];
  let buffer: Block[] = [];
  let length = 0;
  const flush = (): void => {
    if (buffer.length === 0) return;
    const first = buffer[0]!;
    const last = buffer[buffer.length - 1]!;
    chunks.push({
      text: joinChunkText(buffer.map((item) => item.text)),
      start: first.start,
      end: last.end,
      protected: buffer.every((item) => item.protected),
    });
    buffer = [];
    length = 0;
  };

  for (const rawBlock of section.blocks) {
    for (const block of splitLongBlock(rawBlock, options.maxChars)) {
      const sep = buffer.length > 0 ? 2 : 0;
      if (buffer.length > 0 && length + sep + block.text.length > options.maxChars) flush();
      buffer.push(block);
      length += sep + block.text.length;
    }
  }
  flush();
  return chunks;
}

function applyOverlap(blocks: Block[], overlap: number, sectionStart: number): Block[] {
  if (overlap <= 0) return blocks;
  return blocks.map((block, index) => {
    if (index === 0) return block;
    const previous = blocks[index - 1]!;
    const prefix = previous.text.slice(-overlap);
    if (prefix === '') return block;
    return {
      text: `${prefix}${block.text}`,
      start: Math.max(sectionStart, block.start - prefix.length),
      end: block.end,
      protected: block.protected,
    };
  });
}

function mergeSmall(blocks: Block[], options: ChunkOptions): Block[] {
  const merged: Block[] = [];
  let index = 0;
  while (index < blocks.length) {
    const current = blocks[index]!;
    const next = blocks[index + 1];
    if (
      current.text.length < options.minChars &&
      next &&
      current.text.length + 2 + next.text.length <= options.maxChars
    ) {
      merged.push({
        text: `${current.text}\n\n${next.text}`,
        start: current.start,
        end: next.end,
        protected: current.protected && next.protected,
      });
      index += 2;
      continue;
    }
    merged.push(current);
    index += 1;
  }
  return merged;
}

/**
 * 按标题层级与段落边界切块：代码块/表格/脚注保持完整；相邻块重叠 overlap 字符；
 * 小于 minChars 的块尽量并入下一块；块 ID 由 docId + 序号 + 文本确定性派生。
 */
export function chunkDocument(input: ChunkInput): RagChunk[] {
  const options: ChunkOptions = {
    maxChars: input.maxChars ?? DEFAULT_CHUNK_OPTIONS.maxChars,
    minChars: input.minChars ?? DEFAULT_CHUNK_OPTIONS.minChars,
    overlap: input.overlap ?? DEFAULT_CHUNK_OPTIONS.overlap,
    sectionMaxChars: input.sectionMaxChars ?? DEFAULT_CHUNK_OPTIONS.sectionMaxChars,
  };
  if (input.text.trim() === '') return [];
  const sections = parseSections(input.text, options.sectionMaxChars);
  const chunks: RagChunk[] = [];
  let ordinal = 0;
  for (const section of sections) {
    const built = buildSectionChunks(section, options);
    const overlapped = applyOverlap(built, options.overlap, section.start);
    const merged = mergeSmall(overlapped, options);
    for (const block of merged) {
      const text = block.text.trim();
      if (text === '') continue;
      chunks.push({
        id: chunkIdFor(input.docId, ordinal, text),
        docId: input.docId,
        noteId: input.noteId,
        title: input.title,
        section: section.title,
        text,
        start: block.start,
        end: block.end,
        ordinal,
        hash: fnv1a64(text),
      });
      ordinal += 1;
    }
  }
  if (chunks.length === 0) {
    for (const block of fallbackBlocks(input.text, options)) {
      const text = block.text.trim();
      if (text === '') continue;
      chunks.push({
        id: chunkIdFor(input.docId, ordinal, text),
        docId: input.docId,
        noteId: input.noteId,
        title: input.title,
        section: block.section,
        text,
        start: block.start,
        end: block.end,
        ordinal,
        hash: fnv1a64(text),
      });
      ordinal += 1;
    }
  }
  return chunks;
}
