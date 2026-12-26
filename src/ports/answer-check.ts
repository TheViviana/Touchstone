import type { ClaimVerdict, JudgedClaim } from '@kernel';

/** 引用核验端口（ADR 0052）：一次调用对全部有引用标记的句子给出支持结论。 */
export interface ClaimJudgePort {
  judge(input: {
    question: string;
    claims: ReadonlyArray<{ index: number; text: string }>;
    evidence: ReadonlyArray<{ index: number; doc: string; section?: string; text: string }>;
    signal?: AbortSignal;
  }): Promise<JudgedClaim[]>;
}

export type SelfCheckMode = 'off' | 'advisory' | 'blocking';

export type { ClaimVerdict };
