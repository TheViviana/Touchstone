import {
  CLAIM_VERDICTS,
  TouchstoneError,
  buildClaimJudgeSystemPrompt,
  parseStructured,
} from '@kernel';
import type { ClaimVerdict, JudgedClaim } from '@kernel';
import type { ClaimJudgePort } from '@ports';
import { z } from 'zod';
import type { OmlxAdapter } from './omlx';

const judgedSchema = z.object({
  verdicts: z.array(
    z.object({
      index: z.number().int().nonnegative(),
      verdict: z.enum(CLAIM_VERDICTS),
      reason: z.string().optional(),
    }),
  ),
});

/** 模型引用核验（ADR 0052）：结构化输出；JSON 非法或缺少任何句子结论都抛错，由服务降级。 */
export function createOmlxClaimJudge(chat: Pick<OmlxAdapter, 'chat'>): ClaimJudgePort {
  return {
    async judge({ question, claims, evidence, signal, locale }) {
      if (claims.length === 0) return [];
      const result = await chat.chat({
        temperature: 0,
        responseFormat: { type: 'json_object' },
        ...(signal ? { signal } : {}),
        messages: [
          { role: 'system', content: buildClaimJudgeSystemPrompt(locale) },
          {
            role: 'user',
            content: JSON.stringify({
              question,
              claims: claims.map((claim) => ({ index: claim.index, text: claim.text })),
              evidence,
            }),
          },
        ],
      });
      const parsed = parseStructured(result.content, judgedSchema);
      if (!parsed.ok) {
        throw new TouchstoneError(
          'LLM_UNAVAILABLE',
          `Invalid claim verification output: ${parsed.error}`,
        );
      }
      const allowed = new Set(claims.map((claim) => claim.index));
      const seen = new Set<number>();
      const verdicts: JudgedClaim[] = [];
      for (const item of parsed.value.verdicts) {
        if (!allowed.has(item.index) || seen.has(item.index)) continue;
        seen.add(item.index);
        verdicts.push({
          index: item.index,
          verdict: item.verdict as ClaimVerdict,
          ...(item.reason?.trim() ? { reason: item.reason.trim() } : {}),
        });
      }
      if (verdicts.length !== allowed.size) {
        throw new TouchstoneError(
          'LLM_UNAVAILABLE',
          `Claim verification is missing sentence verdicts: expected ${allowed.size}, got ${verdicts.length}`,
        );
      }
      return verdicts;
    },
  };
}
