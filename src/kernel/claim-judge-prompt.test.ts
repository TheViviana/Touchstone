import { expect, test } from 'vitest';
import { buildClaimJudgeSystemPrompt } from './claim-judge-prompt';
import { outputLanguageInstruction } from './i18n';

const ZH_PROMPT =
  '你是严谨的引用核验员。给定问题、若干待核验句子（每条带 index）与编号证据（[n] 对应证据 index），逐句判断该句是否被其标注的引用证据支持：supported = 证据直接支持该句；partial = 部分支持或表述过强；unsupported = 证据不支持或相反。无法判断时判 unsupported，不要编造证据。只返回 JSON 对象：{"verdicts":[{"index":0,"verdict":"supported","reason":"简短理由"}]}，必须覆盖每个待核验句子。';

test('zh-Hans：逐字沿用原引用核验提示词，不追加输出语言指令', () => {
  expect(buildClaimJudgeSystemPrompt()).toBe(ZH_PROMPT);
  expect(buildClaimJudgeSystemPrompt('zh-Hans')).toBe(ZH_PROMPT);
  expect(buildClaimJudgeSystemPrompt('zh-Hans')).not.toContain('請使用繁體中文回答');
  expect(buildClaimJudgeSystemPrompt('zh-Hans')).not.toContain('Respond in English');
});

test('zh-Hant 与 en：完整翻译并各追加一次输出语言指令', () => {
  const hant = buildClaimJudgeSystemPrompt('zh-Hant');
  expect(hant).toContain('你是嚴謹的引用核驗員');
  expect(hant).toContain('必須涵蓋每個待核驗句子');
  expect(hant.endsWith(outputLanguageInstruction('zh-Hant'))).toBe(true);
  expect(hant.split(outputLanguageInstruction('zh-Hant')).length - 1).toBe(1);

  const en = buildClaimJudgeSystemPrompt('en');
  expect(en).toContain('rigorous citation verifier');
  expect(en).toContain('covering every sentence to verify');
  expect(en).not.toContain('|');
  expect(en.endsWith(outputLanguageInstruction('en'))).toBe(true);
  expect(en.split(outputLanguageInstruction('en')).length - 1).toBe(1);
});
