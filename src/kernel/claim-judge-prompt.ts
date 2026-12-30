/**
 * 引用核验系统提示词（ADR 0052）：按 locale 取三语模板，简体逐字沿用原提示词；
 * 非简体在末尾追加输出语言指令（答案核对在追加清单内）。
 */
import { applyOutputLanguage, translate } from './i18n';
import type { Locale } from './i18n';

export function buildClaimJudgeSystemPrompt(locale: Locale = 'zh-Hans'): string {
  return applyOutputLanguage(translate(locale, 'system.answer.claimJudgePrompt'), locale);
}
