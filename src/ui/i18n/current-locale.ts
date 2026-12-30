import { DEFAULT_LOCALE, parseLocale } from '@kernel';
import type { Locale } from '@kernel';

/** 非 React 模块/事件处理中读取当前界面语言：读 html[data-locale]，缺失回落简体。 */
export function documentLocale(): Locale {
  if (typeof document === 'undefined') return DEFAULT_LOCALE;
  return parseLocale(document.documentElement.dataset.locale) ?? DEFAULT_LOCALE;
}
