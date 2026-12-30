/**
 * 结论记录历史时间线（ADR 0089）：每次结论记录或句级标注发生实质变化时追加一条快照摘要。
 * 纯函数负责比较前后快照、按 locale 生成摘要与校验历史条目；持久化随结论记录一起落盘。
 */
import { isRecord } from './guard';
import { translate } from './i18n';
import type { Locale } from './i18n';
import type { Verdict } from './note-meta';
import type { VerdictEvidence } from './verdict-evidence';
import { sanitizeEvidenceList } from './verdict-evidence';

export const HISTORY_MAX = 50;
const REASON_MAX = 1000;
const SUMMARY_MAX = 200;

export interface VerdictSnapshot {
  readonly verdict: Verdict;
  readonly reason: string;
  readonly evidence: readonly VerdictEvidence[];
  readonly annotationCount: number;
}

export interface VerdictHistoryEntry {
  /** 变化发生时间（ISO 字符串）。 */
  readonly at: string;
  readonly verdict: Verdict;
  readonly reason: string;
  readonly evidence: VerdictEvidence[];
  readonly annotationCount: number;
  /** 面向用户的摘要（按生成时语言落盘），如「判定「待验证」→「支持」；补充理由」。 */
  readonly summary: string;
}

function verdictText(verdict: Verdict, locale: Locale): string {
  if (verdict === 'supported') return translate(locale, 'workspace.verdict.supported');
  if (verdict === 'refuted') return translate(locale, 'workspace.verdict.refuted');
  return translate(locale, 'workspace.verdict.open');
}

function normalizeVerdict(value: unknown): Verdict {
  return value === 'supported' || value === 'refuted' ? value : 'open';
}

function evidenceTexts(evidence: readonly VerdictEvidence[]): string[] {
  return evidence.map((item) => item.text);
}

function sameEvidence(a: readonly VerdictEvidence[], b: readonly VerdictEvidence[]): boolean {
  return JSON.stringify(evidenceTexts(a)) === JSON.stringify(evidenceTexts(b));
}

function sameSnapshot(a: VerdictSnapshot, b: VerdictSnapshot): boolean {
  return (
    a.verdict === b.verdict &&
    a.reason.trim() === b.reason.trim() &&
    a.annotationCount === b.annotationCount &&
    sameEvidence(a.evidence, b.evidence)
  );
}

/** 生成一条变化摘要，供历史时间线直接展示；缺省简体与历史输出逐字一致。 */
export function summarizeVerdictChange(
  previous: VerdictSnapshot | null,
  next: VerdictSnapshot,
  locale: Locale = 'zh-Hans',
): string {
  if (!previous) {
    const parts = [
      translate(locale, 'system.verdict.history.verdict', {
        verdict: verdictText(next.verdict, locale),
      }),
    ];
    if (next.reason.trim() !== '') {
      parts.push(translate(locale, 'system.verdict.history.withReason'));
    }
    if (next.evidence.length > 0) {
      parts.push(
        translate(locale, 'verdict.history.evidenceCount', { count: next.evidence.length }),
      );
    }
    if (next.annotationCount > 0) {
      parts.push(
        translate(locale, 'verdict.history.annotationCount', { count: next.annotationCount }),
      );
    }
    const prefix = translate(locale, 'system.verdict.history.createdPrefix');
    return `${prefix}${parts.join(translate(locale, 'system.verdict.history.listSeparator'))}`;
  }
  const changes: string[] = [];
  if (previous.verdict !== next.verdict) {
    changes.push(
      translate(locale, 'system.verdict.history.verdictChange', {
        previous: verdictText(previous.verdict, locale),
        next: verdictText(next.verdict, locale),
      }),
    );
  }
  if (previous.reason.trim() !== next.reason.trim()) {
    if (previous.reason.trim() === '') {
      changes.push(translate(locale, 'system.verdict.history.reasonAdded'));
    } else if (next.reason.trim() === '') {
      changes.push(translate(locale, 'system.verdict.history.reasonCleared'));
    } else {
      changes.push(translate(locale, 'system.verdict.history.reasonChanged'));
    }
  }
  if (!sameEvidence(previous.evidence, next.evidence)) {
    if (previous.evidence.length !== next.evidence.length) {
      changes.push(
        translate(locale, 'system.verdict.history.evidenceChanged', {
          previous: previous.evidence.length,
          next: next.evidence.length,
        }),
      );
    } else {
      changes.push(translate(locale, 'system.verdict.history.evidenceUpdated'));
    }
  }
  if (previous.annotationCount !== next.annotationCount) {
    if (previous.annotationCount === 0) {
      changes.push(
        translate(locale, 'system.verdict.history.annotationsAdded', {
          count: next.annotationCount,
        }),
      );
    } else if (next.annotationCount === 0) {
      changes.push(translate(locale, 'system.verdict.history.annotationsRemoved'));
    } else {
      changes.push(
        translate(locale, 'system.verdict.history.annotationsChanged', {
          previous: previous.annotationCount,
          next: next.annotationCount,
        }),
      );
    }
  }
  return changes.length > 0
    ? changes.join(translate(locale, 'system.verdict.history.changeSeparator'))
    : translate(locale, 'system.verdict.history.updated');
}

/** 追加历史条目：内容无实质变化时不追加；最多保留最近 50 条；摘要按当前 locale 生成。 */
export function appendVerdictHistory(
  history: readonly VerdictHistoryEntry[],
  previous: VerdictSnapshot | null,
  next: VerdictSnapshot,
  at: string,
  locale: Locale = 'zh-Hans',
): VerdictHistoryEntry[] {
  if (previous && sameSnapshot(previous, next)) return [...history];
  const entry: VerdictHistoryEntry = {
    at,
    verdict: next.verdict,
    reason: next.reason.trim().slice(0, REASON_MAX),
    evidence: next.evidence.map((item) => ({ ...item })),
    annotationCount: next.annotationCount,
    summary: summarizeVerdictChange(previous, next, locale).slice(0, SUMMARY_MAX),
  };
  return [...history, entry].slice(-HISTORY_MAX);
}

/** 校验落盘历史：丢弃缺时间/非法项，条数截到最近 50 条；已落盘摘要不改写。 */
export function sanitizeVerdictHistory(
  value: unknown,
  locale: Locale = 'zh-Hans',
): VerdictHistoryEntry[] {
  if (!Array.isArray(value)) return [];
  const result: VerdictHistoryEntry[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    if (typeof item.at !== 'string' || item.at.trim() === '') continue;
    const annotationCount =
      typeof item.annotationCount === 'number' &&
      Number.isFinite(item.annotationCount) &&
      item.annotationCount >= 0
        ? Math.floor(item.annotationCount)
        : 0;
    result.push({
      at: item.at,
      verdict: normalizeVerdict(item.verdict),
      reason: typeof item.reason === 'string' ? item.reason.trim().slice(0, REASON_MAX) : '',
      evidence: sanitizeEvidenceList(item.evidence),
      annotationCount,
      summary:
        typeof item.summary === 'string' && item.summary.trim() !== ''
          ? item.summary.trim().slice(0, SUMMARY_MAX)
          : translate(locale, 'system.verdict.history.updated'),
    });
  }
  return result.slice(-HISTORY_MAX);
}
