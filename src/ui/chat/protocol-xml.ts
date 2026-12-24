const PROTOCOL_TAG =
  'function_calls|function_call|invoke|parameter|new_string|old_string|tool_call|antml:[^>\\s/]+';

const PAIRED_RE = new RegExp(`<(${PROTOCOL_TAG})\\b[^>]*>[\\s\\S]*?<\\/\\1>`, 'gi');
const UNCLOSED_RE = new RegExp(`<(${PROTOCOL_TAG})\\b[^>]*>[\\s\\S]*$`, 'i');
const STRAY_RE = new RegExp(`</?(?:${PROTOCOL_TAG})\\b[^>]*>`, 'gi');

interface FenceSegment {
  text: string;
  inFence: boolean;
}

function isFenceOpen(line: string): { char: string; count: number } | null {
  const match = /^\s*(`{3,}|~{3,})/.exec(line);
  if (!match?.[1]) return null;
  return { char: match[1][0] ?? '`', count: match[1].length };
}

function isFenceClose(line: string, open: { char: string; count: number }): boolean {
  const trimmed = line.trim();
  if (trimmed.length < open.count) return false;
  if (trimmed[0] !== open.char) return false;
  for (const ch of trimmed) if (ch !== open.char) return false;
  return true;
}

/** 按行拆出围栏代码块内外两段，保持原文不丢字符。 */
export function splitFenceSegments(source: string): FenceSegment[] {
  const segments: FenceSegment[] = [];
  const lines = source.split('\n');
  let buffer: string[] = [];
  let open: { char: string; count: number } | null = null;
  let inFence = false;

  const flush = (): void => {
    if (buffer.length === 0) return;
    segments.push({ text: buffer.join('\n'), inFence });
    buffer = [];
  };

  lines.forEach((line, index) => {
    if (open === null && !inFence) {
      const nextOpen = isFenceOpen(line);
      if (nextOpen) {
        flush();
        // Fence opening line is part of the code block segment.
        buffer = [line];
        open = nextOpen;
        inFence = true;
      } else {
        buffer.push(line);
      }
      return;
    }
    buffer.push(line);
    if (open && isFenceClose(line, open) && index > 0) {
      flush();
      open = null;
      inFence = false;
    }
  });
  flush();
  if (segments.length === 0) segments.push({ text: '', inFence: false });
  return segments;
}

/** 仅处理行内反引号之外的部分。 */
function mapOutsideInlineCode(text: string, fn: (chunk: string) => string): string {
  let result = '';
  let plain = '';
  let index = 0;
  const flushPlain = (): void => {
    if (plain.length > 0) result += fn(plain);
    plain = '';
  };
  while (index < text.length) {
    if (text[index] !== '`') {
      plain += text[index];
      index += 1;
      continue;
    }
    let end = index;
    while (end < text.length && text[end] === '`') end += 1;
    const ticks = end - index;
    const delimiter = '`'.repeat(ticks);
    const close = text.indexOf(delimiter, end);
    if (close === -1) {
      plain += text.slice(index);
      break;
    }
    flushPlain();
    result += text.slice(index, close + ticks);
    index = close + ticks;
  }
  flushPlain();
  return result;
}

/** 清理单段非围栏文本里的工具协议标签。 */
export function stripProtocolXmlInText(text: string): string {
  let next = text.replace(PAIRED_RE, '');
  next = next.replace(UNCLOSED_RE, '');
  next = next.replace(STRAY_RE, '');
  return next;
}

/**
 * 剥离模型泄露的工具协议 XML（WorkBuddy 同款规则），保留代码围栏与行内反引号内容。
 * 仅含空白或协议标签时返回空串，便于界面显示占位。
 */
export function stripModelProtocolXml(source: string): string {
  if (!source.includes('<')) return source;
  const cleaned = splitFenceSegments(source)
    .map((segment) =>
      segment.inFence
        ? segment.text
        : mapOutsideInlineCode(segment.text, stripProtocolXmlInText).replace(/\n{3,}/g, '\n\n'),
    )
    .join('\n');
  return cleaned.trim() === '' ? '' : cleaned;
}
