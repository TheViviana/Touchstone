import type { ClaimVerdict, JudgedClaim, Locale } from '@kernel';

/** 引用核验端口（ADR 0052）：一次调用对全部有引用标记的句子给出支持结论。 */
export interface ClaimJudgePort {
  judge(input: {
    question: string;
    claims: ReadonlyArray<{ index: number; text: string }>;
    evidence: ReadonlyArray<{ index: number; doc: string; section?: string; text: string }>;
    signal?: AbortSignal;
    /** 界面语言：决定系统提示词与输出语言指令；缺省简体。 */
    locale?: Locale;
  }): Promise<JudgedClaim[]>;
}

export type SelfCheckMode = 'off' | 'advisory' | 'blocking';

export type { ClaimVerdict };
