/** 结论检验记录：记录每次支持/证伪/待验证的判定理由、证据引用与时间（方案 A）。 */
import type { Verdict } from '@kernel';
import { createLocalStore } from './local-store';

export interface VerdictRecord {
  readonly noteId: string;
  readonly verdict: Verdict;
  readonly reason: string;
  readonly evidence: string[];
  readonly updatedAt: string;
}

type VerdictMap = Record<string, VerdictRecord>;

const verdictStore = createLocalStore<VerdictMap>(
  'touchstone.verdicts.v1',
  () => ({}),
  (value) => {
    const source = (value ?? {}) as Record<string, unknown>;
    const result: VerdictMap = {};
    for (const [noteId, item] of Object.entries(source)) {
      const raw = (item ?? {}) as Partial<VerdictRecord>;
      const verdict: Verdict =
        raw.verdict === 'supported' || raw.verdict === 'refuted' ? raw.verdict : 'open';
      result[noteId] = {
        noteId,
        verdict,
        reason: typeof raw.reason === 'string' ? raw.reason.trim().slice(0, 1000) : '',
        evidence: Array.isArray(raw.evidence)
          ? raw.evidence
              .filter((line): line is string => typeof line === 'string')
              .map((line) => line.trim().slice(0, 300))
              .filter((line) => line !== '')
              .slice(0, 20)
          : [],
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
      };
    }
    return result;
  },
);

export const verdictRecords = {
  subscribe: verdictStore.subscribe,
  all(): VerdictMap {
    return verdictStore.get();
  },
  get(noteId: string): VerdictRecord | null {
    return verdictStore.get()[noteId] ?? null;
  },
  save(input: {
    noteId: string;
    verdict: Verdict;
    reason: string;
    evidence: readonly string[];
    updatedAt?: string;
  }): VerdictRecord {
    const record: VerdictRecord = {
      noteId: input.noteId,
      verdict: input.verdict,
      reason: input.reason.trim().slice(0, 1000),
      evidence: input.evidence
        .map((line) => line.trim().slice(0, 300))
        .filter((line) => line !== '')
        .slice(0, 20),
      updatedAt: input.updatedAt ?? new Date().toISOString(),
    };
    verdictStore.update((current) => ({ ...current, [record.noteId]: record }));
    return record;
  },
};
