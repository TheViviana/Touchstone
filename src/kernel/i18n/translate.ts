import type { Locale } from './locale';
import { MESSAGES } from './messages';
import type { MessageKey } from './messages';
import type { MessageRow } from './types';

const PLACEHOLDER = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

function columnOf(locale: Locale): 0 | 1 | 2 {
  if (locale === 'zh-Hant') return 1;
  if (locale === 'en') return 2;
  return 0;
}

function interpolate(template: string, params?: Readonly<Record<string, string | number>>): string {
  return template.replace(PLACEHOLDER, (match: string, name: string) => {
    if (params && Object.prototype.hasOwnProperty.call(params, name)) {
      return String(params[name]);
    }
    return match;
  });
}

/**
 * 纯函数翻译：按 locale 取三语列；英文列支持 `单数|复数`（仅当 params.count 为数字时按
 * count === 1 取形，否则保留原串）；占位符缺参时保留原样；未知 key 回落为 key 字符串。
 */
export function translate(
  locale: Locale,
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
): string {
  const row = (MESSAGES as Readonly<Record<string, MessageRow>>)[key];
  if (!row) return String(key);
  let text = row[columnOf(locale)];
  if (locale === 'en' && text.includes('|') && typeof params?.count === 'number') {
    const separator = text.indexOf('|');
    const singular = text.slice(0, separator);
    const plural = text.slice(separator + 1);
    text = params.count === 1 ? singular : plural;
  }
  return interpolate(text, params);
}
