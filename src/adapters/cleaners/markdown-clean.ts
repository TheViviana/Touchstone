import type { RemovedBlock } from '@kernel';
import type { Cleaner, CleanerResult } from '@ports';

/** 独立页码行：1 / - 3 - / 3 / 10 / Page 3 of 10 / 第 3 页（共 10 页）。 */
const PAGE_NUMBER =
  /^(?:第\s*\d+\s*页(?:\s*[,，/]?\s*共?\s*\d+\s*页)?|page\s+\d+(?:\s*(?:of|\/)\s*\d+)?|[-–—]?\s*\d{1,4}\s*[-–—]?|\d{1,4}\s*\/\s*\d{1,4})$/i;
const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})/;
const BLOCK_START =
  /^\s{0,3}(?:#{1,6}\s|>|[-*+]\s|\d+[.)]\s|\||!\[|<|\$\$|\[\^|(?:-{3,}|\*{3,}|_{3,})\s*$)/;
const FRONTMATTER_END = /^(?:---|\.\.\.)\s*$/;

function protectedLines(lines: readonly string[]): Set<number> {
  const protectedSet = new Set<number>();
  let fence: { char: string; length: number } | null = null;
  let inMath = false;
  let inComment = false;
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index] ?? '';
    const trimmed = raw.trim();
    if (index === 0 && trimmed === '---') {
      protectedSet.add(index);
      for (let end = 1; end < Math.min(lines.length, 60); end += 1) {
        protectedSet.add(end);
        if (FRONTMATTER_END.test(lines[end]?.trim() ?? '')) break;
      }
      continue;
    }
    if (fence !== null) {
      protectedSet.add(index);
      const close = new RegExp(`^\\s{0,3}${fence.char === '`' ? '`' : '~'}{${fence.length},}\\s*$`);
      if (close.test(raw)) fence = null;
      continue;
    }
    const open = FENCE_OPEN.exec(raw);
    if (open !== null) {
      const marker = open[1] ?? '```';
      fence = { char: marker[0] ?? '`', length: marker.length };
      protectedSet.add(index);
      continue;
    }
    if (trimmed === '$$') {
      protectedSet.add(index);
      inMath = !inMath;
      continue;
    }
    if (inMath) {
      protectedSet.add(index);
      continue;
    }
    if (inComment) {
      protectedSet.add(index);
      if (trimmed.includes('-->')) inComment = false;
      continue;
    }
    if (trimmed.startsWith('<!--') && !trimmed.includes('-->')) {
      protectedSet.add(index);
      inComment = true;
    }
  }
  return protectedSet;
}

function isRepeatCandidate(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 4 || trimmed.length > 80) return false;
  if (BLOCK_START.test(trimmed)) return false;
  if (/[。！？!?；;]$/.test(trimmed)) return false;
  return true;
}

function normalizedRepeat(line: string): string {
  return line.trim().replace(/\d+/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function isProtectedProtectedLine(line: string): boolean {
  return /^\s{4,}\S/.test(line);
}

function joinPair(previous: string, next: string): { text: string; joined: boolean } {
  const left = previous.replace(/\s+$/, '');
  const right = next.replace(/^\s+/, '');
  if (left === '' || right === '') return { text: previous, joined: false };
  if (BLOCK_START.test(previous) || BLOCK_START.test(next))
    return { text: previous, joined: false };
  // 两个空格或反斜杠结尾是显式硬换行，不能合并。
  if (/ {2,}$/.test(previous) || /\\$/.test(previous)) return { text: previous, joined: false };
  if (/^\s{4,}\S/.test(previous) || /^\s{4,}\S/.test(next))
    return { text: previous, joined: false };
  if (/[A-Za-z0-9]-$/.test(left) && /^[a-z]/.test(right)) {
    return { text: `${left.slice(0, -1)}${right}`, joined: true };
  }
  const asciiBoundary = /[A-Za-z0-9,.;:!?)]$/.test(left) && /^[A-Za-z0-9(`"']/.test(right);
  return { text: asciiBoundary ? `${left} ${right}` : `${left}${right}`, joined: true };
}

export function cleanMarkdown(body: string): CleanerResult {
  const normalized = body.replace(/\r\n/g, '\n');
  const hadTrailingNewline = normalized.endsWith('\n');
  const lines = normalized.split('\n');
  if (hadTrailingNewline) lines.pop();
  const offsets: number[] = [];
  let cursor = 0;
  for (const line of lines) {
    offsets.push(cursor);
    cursor += line.length + 1;
  }

  const protectedSet = protectedLines(lines);
  const repeatPositions = new Map<string, number[]>();
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (protectedSet.has(index) || !isRepeatCandidate(line)) continue;
    const key = normalizedRepeat(line);
    const list = repeatPositions.get(key) ?? [];
    list.push(index);
    repeatPositions.set(key, list);
  }

  const removedIndexes = new Map<number, { kind: string; reason: string }>();
  for (const positions of repeatPositions.values()) {
    if (positions.length < 2) continue;
    // 只有跨足够远重复才像页眉页脚；相邻重复行可能是正文里的强调或短句。
    if ((positions[positions.length - 1] ?? 0) - (positions[0] ?? 0) < 5) continue;
    if (positions.some((position, i) => i > 0 && position === (positions[i - 1] ?? -99) + 1)) {
      continue;
    }
    for (const position of positions) {
      removedIndexes.set(position, {
        kind: 'header-footer',
        reason: `重复页眉/页脚（相似行出现 ${positions.length} 次，已归一化数字）`,
      });
    }
  }
  for (let index = 0; index < lines.length; index += 1) {
    if (protectedSet.has(index)) continue;
    const trimmed = (lines[index] ?? '').trim();
    if (!PAGE_NUMBER.test(trimmed)) continue;
    if (isProtectedProtectedLine(lines[index] ?? '')) continue;
    removedIndexes.set(index, { kind: 'page-number', reason: '独立页码行' });
  }

  // 先保留未被删除的行（尚未合并），用于 clean 报告源计数。
  const sourceLines = lines.filter((_, index) => !removedIndexes.has(index));
  const sourceBody = `${sourceLines.join('\n')}${hadTrailingNewline ? '\n' : ''}`;

  type OutLine = { text: string; firstIndex: number; lastIndex: number };
  const output: OutLine[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (removedIndexes.has(index)) continue;
    const line = lines[index] ?? '';
    const last = output[output.length - 1];
    if (
      last !== undefined &&
      last.lastIndex === index - 1 &&
      !protectedSet.has(last.lastIndex) &&
      !protectedSet.has(index) &&
      line.trim() !== '' &&
      last.text.trim() !== '' &&
      !removedIndexes.has(last.lastIndex)
    ) {
      const merged = joinPair(last.text, line);
      if (merged.joined) {
        last.text = merged.text;
        last.lastIndex = index;
        continue;
      }
    }
    output.push({ text: line, firstIndex: index, lastIndex: index });
  }

  const outputOffsets: number[] = [];
  let cleanedCursor = 0;
  for (const item of output) {
    outputOffsets.push(cleanedCursor);
    cleanedCursor += item.text.length + 1;
  }
  const cleanedBody = `${output.map((item) => item.text).join('\n')}${hadTrailingNewline ? '\n' : ''}`;

  const removedBlocks: RemovedBlock[] = [];
  for (const [index, meta] of [...removedIndexes.entries()].sort((a, b) => a[0] - b[0])) {
    const text = lines[index] ?? '';
    const start = offsets[index] ?? 0;
    // 第一个起始行号大于该删除行的输出行，就是它在清洗后正文中的插入位置。
    let outputOffset = cleanedBody.length;
    for (let outIndex = 0; outIndex < output.length; outIndex += 1) {
      const item = output[outIndex];
      if (item !== undefined && item.firstIndex > index) {
        outputOffset = outputOffsets[outIndex] ?? cleanedBody.length;
        break;
      }
    }
    // 用清洗后正文里的插入位置作为恢复锚点，避免多行合并后原字符偏移失真。
    removedBlocks.push({
      kind: meta.kind,
      text,
      sourceOffset: [start, start + text.length],
      outputOffset,
      reason: meta.reason,
      confirmed: false,
    });
  }

  const mergedLines = lines.length - removedIndexes.size - output.length;
  return {
    body: cleanedBody,
    sourceBody,
    removedBlocks,
    mergedLines: Math.max(0, mergedLines),
    warnings: [],
  };
}

export function createMarkdownCleaner(): Cleaner {
  return {
    mode: 'clean',
    async clean(body) {
      return cleanMarkdown(body);
    },
  };
}
