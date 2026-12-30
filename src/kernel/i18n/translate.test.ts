import { expect, test } from 'vitest';
import {
  DEFAULT_LOCALE,
  LOCALES,
  LOCALE_LABELS,
  LOCALE_STORAGE_KEY,
  MESSAGES,
  htmlLang,
  intlLocale,
  parseLocale,
  translate,
} from './index';
import type { MessageKey, MessageRow } from './index';

const PLACEHOLDER = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

function placeholders(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((match) => match[1] ?? ''))].sort();
}

test('parseLocale 仅接受三个合法值，其余一律返回 null', () => {
  for (const locale of LOCALES) {
    expect(parseLocale(locale)).toBe(locale);
  }
  for (const bad of [null, undefined, 42, 'zh-CN', 'EN', '', {}, []]) {
    expect(parseLocale(bad)).toBeNull();
  }
});

test('htmlLang 与常量映射', () => {
  expect(htmlLang('zh-Hans')).toBe('zh-CN');
  expect(htmlLang('zh-Hant')).toBe('zh-TW');
  expect(htmlLang('en')).toBe('en');
  expect(intlLocale('zh-Hans')).toBe('zh-CN');
  expect(intlLocale('zh-Hant')).toBe('zh-TW');
  expect(intlLocale('en')).toBe('en-US');
  expect(DEFAULT_LOCALE).toBe('zh-Hans');
  expect(LOCALE_STORAGE_KEY).toBe('touchstone.locale');
  expect(LOCALE_LABELS).toEqual({
    'zh-Hans': '简体中文',
    'zh-Hant': '繁體中文',
    en: 'English',
  });
});

test('translate 按 locale 取三语列', () => {
  expect(translate('zh-Hans', 'settings.general.languageTitle')).toBe('界面语言');
  expect(translate('zh-Hant', 'settings.general.languageTitle')).toBe('介面語言');
  expect(translate('en', 'settings.general.languageTitle')).toBe('Interface language');
});

test('占位符替换、缺参保留与 {{name}} 不被破坏', () => {
  expect(translate('zh-Hans', 'settings.general.greetingLabel')).toBe(
    '问候语（支持 {{name}} 占位符）',
  );
  expect(translate('zh-Hant', 'settings.general.greetingLabel')).toBe(
    '問候語（支援 {{name}} 佔位符）',
  );
  expect(translate('en', 'settings.general.greetingLabel')).toBe(
    'Greeting (supports {{name}} placeholder)',
  );
  expect(translate('zh-Hans', 'settings.general.greetingLabel', { name: 'Ada' })).toBe(
    '问候语（支持 {Ada} 占位符）',
  );
  expect(translate('en', 'settings.general.greetingLabel', { name: 'Ada' })).toBe(
    'Greeting (supports {Ada} placeholder)',
  );
  expect(translate('zh-Hans', 'settings.general.greetingLabel', { other: 'x' })).toBe(
    '问候语（支持 {{name}} 占位符）',
  );
});

test('英文单复数仅在 count 为数字时按 count === 1 取形，无 count 保留 |', () => {
  const catalog = MESSAGES as unknown as Record<string, MessageRow>;
  const key = 'test.plural.items' as MessageKey;
  catalog[key] = ['{count} 项', '{count} 項', '{count} item|{count} items'];
  try {
    expect(translate('en', key, { count: 1 })).toBe('1 item');
    expect(translate('en', key, { count: 0 })).toBe('0 items');
    expect(translate('en', key, { count: 2 })).toBe('2 items');
    expect(translate('en', key)).toBe('{count} item|{count} items');
    expect(translate('en', key, { count: '1' })).toBe('1 item|1 items');
    expect(translate('zh-Hans', key, { count: 1 })).toBe('1 项');
    expect(translate('zh-Hant', key, { count: 2 })).toBe('2 項');
  } finally {
    delete catalog[key];
  }
});

test('非法 key 回落为 key 字符串', () => {
  expect(translate('en', 'settings.general.missing' as MessageKey)).toBe(
    'settings.general.missing',
  );
});

test('目录自身校验：每行三列非空、占位符一致、英文复数形态合法', () => {
  const entries = Object.entries(MESSAGES);
  expect(entries.length).toBeGreaterThan(0);
  for (const [key, row] of entries) {
    expect(row, key).toHaveLength(3);
    for (const column of row) {
      expect(column.trim().length, key).toBeGreaterThan(0);
    }
    const [zhHans, zhHant, en] = row;
    expect(placeholders(zhHans), key).toEqual(placeholders(zhHant));
    expect(placeholders(zhHans), key).toEqual(placeholders(en));
    if (en.includes('|')) {
      const parts = en.split('|');
      expect(parts, key).toHaveLength(2);
      for (const part of parts) {
        expect(part, key).toContain('{count}');
        expect(placeholders(part), key).toEqual(placeholders(zhHans));
      }
    }
  }
});
