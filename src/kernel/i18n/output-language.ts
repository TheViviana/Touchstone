import type { Locale } from './locale';
import { translate } from './translate';

/** 界面语言对应的输出语言末尾指令；简体返回空串（维持按提问语言作答，不改一字）。 */
export function outputLanguageInstruction(locale: Locale): string {
  if (locale === 'zh-Hans') return '';
  return translate(locale, 'outputLanguage.instruction');
}

/**
 * 在最终系统提示词末尾追加输出语言指令：简体原样返回；非简体空行分隔追加；
 * 已包含同一指令时不重复追加。调用方对「任务已显式指定目标语言」的路径可不调用（如翻译服务）。
 */
export function applyOutputLanguage(systemPrompt: string, locale: Locale): string {
  if (locale === 'zh-Hans') return systemPrompt;
  const instruction = outputLanguageInstruction(locale);
  if (instruction === '') return systemPrompt;
  if (systemPrompt.includes(instruction)) return systemPrompt;
  const trimmed = systemPrompt.trimEnd();
  return trimmed === '' ? instruction : `${trimmed}\n\n${instruction}`;
}
