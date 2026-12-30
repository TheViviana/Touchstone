/**
 * 结论记录历史时间线（ADR 0089）：每次结论记录或句级标注发生实质变化时追加一条快照摘要。
 * 纯函数负责比较前后快照、生成中文摘要与校验历史条目；持久化随结论记录一起落盘。
 */
import { isRecord } from './guard';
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
  /** 面向用户的中文摘要，如「判定「待验证」→「支持」；补充理由」。 */
  readonly summary: string;
}

const VERDICT_TEXT: Record<Verdict, string> = {
  supported: '支持',
  refuted: '证伪',
  open: '待验证',
};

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

/** 生成一条变化摘要，供历史时间线直接展示。 */
export function summarizeVerdictChange(
  previous: VerdictSnapshot | null,
  next: VerdictSnapshot,
): string {
  const label = (value: Verdict): string => VERDICT_TEXT[value];
  if (!previous) {
    const parts = [`判定「${label(next.verdict)}」`];
    if (next.reason.trim() !== '') parts.push('带理由');
    if (next.evidence.length > 0) parts.push(`证据 ${next.evidence.length} 条`);
    if (next.annotationCount > 0) parts.push(`句级标注 ${next.annotationCount} 处`);
    return `创建记录：${parts.join('，')}`;
  }
  const changes: string[] = [];
  if (previous.verdict !== next.verdict) {
    changes.push(`判定「${label(previous.verdict)}」→「${label(next.verdict)}」`);
  }
  if (previous.reason.trim() !== next.reason.trim()) {
    if (previous.reason.trim() === '') changes.push('补充理由');
    else if (next.reason.trim() === '') changes.push('清空理由');
    else changes.push('修改理由');
  }
  if (!sameEvidence(previous.evidence, next.evidence)) {
    if (previous.evidence.length !== next.evidence.length) {
      changes.push(`证据 ${previous.evidence.length} → ${next.evidence.length} 条`);
    } else {
      changes.push('更新证据');
    }
  }
  if (previous.annotationCount !== next.annotationCount) {
    if (previous.annotationCount === 0)
      changes.push(`添加句级标注（共 ${next.annotationCount} 处）`);
    else if (next.annotationCount === 0) changes.push('移除全部句级标注');
    else changes.push(`句级标注 ${previous.annotationCount} → ${next.annotationCount} 处`);
  }
  return changes.length > 0 ? changes.join('；') : '更新记录';
}

/** 追加历史条目：内容无实质变化时不追加；最多保留最近 50 条。 */
export function appendVerdictHistory(
  history: readonly VerdictHistoryEntry[],
  previous: VerdictSnapshot | null,
  next: VerdictSnapshot,
  at: string,
): VerdictHistoryEntry[] {
  if (previous && sameSnapshot(previous, next)) return [...history];
  const entry: VerdictHistoryEntry = {
    at,
    verdict: next.verdict,
    reason: next.reason.trim().slice(0, REASON_MAX),
    evidence: next.evidence.map((item) => ({ ...item })),
    annotationCount: next.annotationCount,
    summary: summarizeVerdictChange(previous, next).slice(0, SUMMARY_MAX),
  };
  return [...history, entry].slice(-HISTORY_MAX);
}

/** 校验落盘历史：丢弃缺时间/非法项，条数截到最近 50 条。 */
export function sanitizeVerdictHistory(value: unknown): VerdictHistoryEntry[] {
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
          : '更新记录',
    });
  }
  return result.slice(-HISTORY_MAX);
}
