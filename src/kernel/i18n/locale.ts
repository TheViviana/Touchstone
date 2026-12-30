export const LOCALES = ['zh-Hans', 'zh-Hant', 'en'] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'zh-Hans';

/** 三档始终以本族文字显示，不随当前语言变化。 */
export const LOCALE_LABELS: Readonly<Record<Locale, string>> = {
  'zh-Hans': '简体中文',
  'zh-Hant': '繁體中文',
  en: 'English',
};

export const LOCALE_STORAGE_KEY = 'touchstone.locale';

export function parseLocale(value: unknown): Locale | null {
  if (typeof value !== 'string') return null;
  return (LOCALES as readonly string[]).includes(value) ? (value as Locale) : null;
}

export function htmlLang(locale: Locale): string {
  if (locale === 'zh-Hant') return 'zh-TW';
  if (locale === 'en') return 'en';
  return 'zh-CN';
}

/** 供 `Intl` / `toLocaleTimeString` 等日期时间格式化使用的 BCP 47 标签。 */
export function intlLocale(locale: Locale): 'zh-CN' | 'zh-TW' | 'en-US' {
  if (locale === 'zh-Hant') return 'zh-TW';
  if (locale === 'en') return 'en-US';
  return 'zh-CN';
}
