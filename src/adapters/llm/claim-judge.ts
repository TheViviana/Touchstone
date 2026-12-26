import { CLAIM_VERDICTS, TouchstoneError, parseStructured } from '@kernel';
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

const SYSTEM_PROMPT = [
  '你是严谨的引用核验员。给定问题、若干待核验句子（每条带 index）与编号证据（[n] 对应证据 index），',
  '逐句判断该句是否被其标注的引用证据支持：',
  'supported = 证据直接支持该句；partial = 部分支持或表述过强；unsupported = 证据不支持或相反。',
  '无法判断时判 unsupported，不要编造证据。只返回 JSON 对象：',
  '{"verdicts":[{"index":0,"verdict":"supported","reason":"简短理由"}]}，必须覆盖每个待核验句子。',
].join('');

/** 模型引用核验（ADR 0052）：结构化输出；JSON 非法或缺少任何句子结论都抛错，由服务降级。 */
export function createOmlxClaimJudge(chat: Pick<OmlxAdapter, 'chat'>): ClaimJudgePort {
  return {
    async judge({ question, claims, evidence, signal }) {
      if (claims.length === 0) return [];
      const result = await chat.chat({
        temperature: 0,
        responseFormat: { type: 'json_object' },
        ...(signal ? { signal } : {}),
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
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
        throw new TouchstoneError('LLM_UNAVAILABLE', `引用核验输出无效：${parsed.error}`);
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
          `引用核验缺少句子结论：期望 ${allowed.size}，实际 ${verdicts.length}`,
        );
      }
      return verdicts;
    },
  };
}
