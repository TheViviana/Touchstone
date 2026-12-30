import {
  DEFAULT_LOCALE,
  buildClaimChecks,
  countClaimChecks,
  shouldBlockAdopt,
  splitClaims,
  translate,
} from '@kernel';
import type { ClaimCheck, ClaimCounts, Locale } from '@kernel';
import type { ClaimJudgePort, SelfCheckMode } from '@ports';

export interface AnswerCheckInput {
  question: string;
  answer: string;
  citations: ReadonlyArray<{ doc: string; text?: string; section?: string }>;
  locale?: Locale;
}

export interface AnswerCheckReport {
  mode: SelfCheckMode;
  claims: ClaimCheck[];
  counts: ClaimCounts;
  /** 是否存在核验失败（unsupported 或 unverified）。 */
  failed: boolean;
  /** 模型不可用/超时/输出无效而降级为未核验。 */
  degraded: boolean;
  degradedReason?: string;
  checkedAt: string;
  /** blocking 模式核验失败时为 false：调用方不得把回答写入待验证。 */
  canAdopt: boolean;
}

export interface AnswerCheckDeps {
  judge?: ClaimJudgePort | null;
  clock: { now(): string };
  mode: () => SelfCheckMode;
  timeoutMs?: number;
  locale?: Locale;
}

export interface AnswerCheckService {
  mode(): SelfCheckMode;
  check(input: AnswerCheckInput, options?: { signal?: AbortSignal }): Promise<AnswerCheckReport>;
}

const DEFAULT_TIMEOUT_MS = 20_000;

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(timeoutMessage));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * 引用核验与答案自检服务（ADR 0052）：核验是可选增强，任何失败都降级为「未核验」，
 * 不阻断问答本身；只有 blocking 模式且核验失败时才把 canAdopt 置 false。
 */
export function createAnswerCheckService(deps: AnswerCheckDeps): AnswerCheckService {
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function check(
    input: AnswerCheckInput,
    options: { signal?: AbortSignal } = {},
  ): Promise<AnswerCheckReport> {
    const locale = input.locale ?? deps.locale ?? DEFAULT_LOCALE;
    const mode = deps.mode();
    const claims = splitClaims(input.answer);
    const judged = claims.filter((claim) =>
      claim.markers.some((marker) => marker >= 1 && marker <= input.citations.length),
    );

    let degradedReason: string | undefined;
    let verdicts: Awaited<ReturnType<ClaimJudgePort['judge']>> = [];
    if (judged.length > 0) {
      if (!deps.judge) {
        degradedReason = translate(locale, 'service.chat.answerCheck.modelMissing');
      } else {
        try {
          verdicts = await withTimeout(
            deps.judge.judge({
              question: input.question,
              claims: judged.map((claim) => ({ index: claim.index, text: claim.text })),
              evidence: input.citations.map((citation, position) => ({
                index: position + 1,
                doc: citation.doc,
                ...(citation.section ? { section: citation.section } : {}),
                text: citation.text ?? '',
              })),
              ...(options.signal ? { signal: options.signal } : {}),
              locale,
            }),
            timeoutMs,
            translate(locale, 'service.chat.answerCheck.timeout'),
          );
        } catch (error) {
          degradedReason = error instanceof Error && error.message ? error.message : String(error);
        }
      }
    }

    const checks = buildClaimChecks(claims, input.citations.length, verdicts);
    const counts = countClaimChecks(checks);
    // 调用方判为需核验的句子若没有拿到结论，视为未核验；缺结论同样属于核验失败。
    const missingVerdict = judged.some(
      (claim) => !verdicts.some((verdict) => verdict.index === claim.index),
    );
    const degraded = degradedReason !== undefined || missingVerdict;
    return {
      mode,
      claims: checks,
      counts,
      failed: counts.unsupported > 0 || counts.unverified > 0,
      degraded,
      ...(degradedReason
        ? { degradedReason }
        : missingVerdict
          ? { degradedReason: translate(locale, 'service.chat.answerCheck.missingVerdicts') }
          : {}),
      checkedAt: deps.clock.now(),
      canAdopt: !shouldBlockAdopt(mode, counts),
    };
  }

  return { mode: deps.mode, check };
}
