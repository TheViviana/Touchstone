/**
 * 句级标注（ADR 0088 方案 B）：在笔记正文里选中一句话/一段话，标记「支持 / 证伪 / 待验证」
 * 并附一句理由。纯函数只做校验与定位，持久化在结论记录（`.touchstone/verdicts/records.json`）。
 */
import { isRecord } from './guard';
import type { Verdict } from './note-meta';

export const ANNOTATION_QUOTE_MAX = 2000;
export const ANNOTATION_REASON_MAX = 500;
export const ANNOTATIONS_MAX = 100;

export interface VerdictAnnotation {
  readonly id: string;
  /** 被标注的原文（保存时去掉首尾空白，用于正文变动后重新定位）。 */
  readonly quote: string;
  /** 保存时的字符起止位置（仅作为定位提示；正文改动后按 quote 重新查找）。 */
  readonly start: number;
  readonly end: number;
  readonly verdict: Verdict;
  readonly reason: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface VerdictAnnotationInput {
  readonly quote: string;
  readonly start?: number;
  readonly end?: number;
  readonly verdict: Verdict;
  readonly reason?: string;
}

export interface AnnotationRange {
  readonly start: number;
  readonly end: number;
}

function normalizeVerdict(value: unknown): Verdict {
  return value === 'supported' || value === 'refuted' ? value : 'open';
}

function normalizeOffset(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

/** 归一化单条已落盘标注；缺少 id 或原文为空的条目视为损坏丢弃。 */
export function sanitizeAnnotation(raw: unknown): VerdictAnnotation | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 80) : '';
  const quote =
    typeof raw.quote === 'string' ? raw.quote.trim().slice(0, ANNOTATION_QUOTE_MAX) : '';
  if (id === '' || quote === '') return null;
  const start = normalizeOffset(raw.start);
  const fallbackEnd = start + quote.length;
  const endInput = normalizeOffset(raw.end);
  const end = endInput > start ? endInput : fallbackEnd;
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : '';
  const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt;
  return {
    id,
    quote,
    start,
    end,
    verdict: normalizeVerdict(raw.verdict),
    reason: typeof raw.reason === 'string' ? raw.reason.trim().slice(0, ANNOTATION_REASON_MAX) : '',
    createdAt,
    updatedAt,
  };
}

/** 校验并归一化标注列表：去重 id、丢弃非法项、最多保留 100 条。 */
export function sanitizeAnnotations(value: unknown): VerdictAnnotation[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: VerdictAnnotation[] = [];
  for (const item of value) {
    const annotation = sanitizeAnnotation(item);
    if (!annotation || seen.has(annotation.id)) continue;
    seen.add(annotation.id);
    result.push(annotation);
    if (result.length >= ANNOTATIONS_MAX) break;
  }
  return result;
}

/** 规整用户输入：原文去首尾空白后为空则返回 null；偏移量夹到合法非负整数。 */
export function cleanAnnotationInput(input: VerdictAnnotationInput): {
  quote: string;
  start: number;
  end: number;
  verdict: Verdict;
  reason: string;
} | null {
  const quote = input.quote.trim().slice(0, ANNOTATION_QUOTE_MAX);
  if (quote === '') return null;
  const start = normalizeOffset(input.start);
  const endInput = normalizeOffset(input.end);
  const end = endInput > start ? endInput : start + quote.length;
  return {
    quote,
    start,
    end,
    verdict: normalizeVerdict(input.verdict),
    reason: (input.reason ?? '').trim().slice(0, ANNOTATION_REASON_MAX),
  };
}

/**
 * 在当前正文里定位标注：优先用保存时的 hintStart 校验，命中即用；否则整篇搜索原文。
 * 找不到（正文已改动或原文被删）返回 null，由界面显示「原文已变化」。
 */
export function locateAnnotation(
  body: string,
  quote: string,
  hintStart = 0,
): AnnotationRange | null {
  if (quote === '') return null;
  if (
    hintStart >= 0 &&
    hintStart + quote.length <= body.length &&
    body.slice(hintStart, hintStart + quote.length) === quote
  ) {
    return { start: hintStart, end: hintStart + quote.length };
  }
  const found = body.indexOf(quote);
  return found < 0 ? null : { start: found, end: found + quote.length };
}
