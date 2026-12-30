/**
 * 结论记录的证据条目：把每行文本解析成可回跳的结构（ADR 0084 / 0085 阶段一）。
 * 文本仍是唯一可编辑真源（textarea 每行一条），结构字段解析后随记录落盘：
 * - `第 12 页` / `p.12` / `page 12-15` → kind=page，locator 为页码或页码范围；
 * - `https://…` → kind=url，ref 为链接；
 * - `[[笔记 id 或标题]]` / `笔记: 标题` / `note: 标题` → kind=note，ref 为笔记 id 或标题（`#章节`、`|别名` 只保留主干）；
 * - 以 `>` 开头或用「」『』“”""包裹 → kind=quote；
 * - 其余 → kind=manual。
 */

export const EVIDENCE_KINDS = ['note', 'url', 'page', 'quote', 'manual'] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

export interface VerdictEvidence {
  kind: EvidenceKind;
  /** 原始一行文本（去首尾空白、上限 300 字），textarea 回显与脏检查都以它为准。 */
  text: string;
  /** 可回跳目标：note → 笔记 id；url → http(s) 链接。 */
  ref?: string;
  /** 定位：页码或页码范围（如 `12`、`12-15`）。 */
  locator?: string;
}

const MAX_TEXT = 300;
const MAX_ITEMS = 20;
const MAX_REF = 500;

const URL_PATTERN = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&*+,;=%]+/i;
// 双链目标可以是笔记 id，也可以是中文标题（如 `[[另一篇]]`、`[[备份策略#章节]]`），取 `#` 前的主干作为 ref。
const NOTE_PATTERNS: readonly RegExp[] = [
  /^\[\[([^[\]|#]{1,64})(?:#[^[\]|]{0,64})?(?:\|[^[\]]{0,64})?\]\]/,
  /^(?:笔记|note)\s*[:：]\s*([^\s,，;；]{1,64})(?=$|[\s,，;；])/i,
];
const PAGE_PATTERNS: readonly RegExp[] = [
  /第\s*(\d{1,6})(?:\s*[-–—~至]\s*(\d{1,6}))?\s*页/,
  /(?:^|[\s(（])(?:page|[pP]\.?)\s*(\d{1,6})(?:\s*[-–—~]\s*(\d{1,6}))?(?=$|[\s)）,，。.;；:：])/i,
];
const QUOTE_PAIRS: readonly (readonly [string, string])[] = [
  ['「', '」'],
  ['『', '』'],
  ['“', '”'],
  ['"', '"'],
];

function stripTrailingPunctuation(url: string): string {
  return url.replace(/[.,;:!?，。；：！？]+$/u, '');
}

function isQuote(text: string): boolean {
  if (text.startsWith('>')) return true;
  return QUOTE_PAIRS.some(
    ([open, close]) =>
      text.length > open.length + close.length && text.startsWith(open) && text.endsWith(close),
  );
}

/** 解析单行证据文本；空行返回 null。 */
export function parseEvidenceLine(line: string): VerdictEvidence | null {
  const text = line.trim().slice(0, MAX_TEXT);
  if (text === '') return null;
  for (const pattern of NOTE_PATTERNS) {
    const id = pattern.exec(text)?.[1]?.trim();
    if (id) return { kind: 'note', text, ref: id };
  }
  const url = URL_PATTERN.exec(text)?.[0];
  if (url) {
    const ref = stripTrailingPunctuation(url).slice(0, MAX_REF);
    if (ref.length > 'https://'.length) return { kind: 'url', text, ref };
  }
  for (const pattern of PAGE_PATTERNS) {
    const match = pattern.exec(text);
    const start = match?.[1];
    if (start) {
      const end = match?.[2];
      const locator = end ? `${start}-${end}` : start;
      return { kind: 'page', text, locator };
    }
  }
  if (isQuote(text)) return { kind: 'quote', text };
  return { kind: 'manual', text };
}

/** 把多行证据文本解析为结构化条目：丢弃空行，最多保留 20 条。 */
export function parseEvidenceLines(lines: readonly string[]): VerdictEvidence[] {
  const items: VerdictEvidence[] = [];
  for (const line of lines) {
    const item = parseEvidenceLine(line);
    if (!item) continue;
    items.push(item);
    if (items.length >= MAX_ITEMS) break;
  }
  return items;
}

/**
 * 校验并归一化落盘/导入的证据列表：兼容旧版纯文本数组与结构化对象数组，
 * 文本一律重新解析成规范结构（幂等），丢弃非字符串/空文本/超出上限的条目。
 */
export function sanitizeEvidenceList(value: unknown): VerdictEvidence[] {
  if (!Array.isArray(value)) return [];
  const texts: string[] = [];
  for (const item of value) {
    if (typeof item === 'string') texts.push(item);
    else if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
      const text = (item as { text?: unknown }).text;
      if (typeof text === 'string') texts.push(text);
    }
  }
  return parseEvidenceLines(texts);
}
