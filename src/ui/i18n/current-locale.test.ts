import { afterEach, expect, test } from 'vitest';
import { documentLocale } from './current-locale';

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.locale;
  document.documentElement.lang = '';
});

test('无 data-locale 时回落简体中文', () => {
  expect(documentLocale()).toBe('zh-Hans');
});

test('en 与 zh-Hant 返回对应语言', () => {
  document.documentElement.dataset.locale = 'en';
  expect(documentLocale()).toBe('en');
  document.documentElement.dataset.locale = 'zh-Hant';
  expect(documentLocale()).toBe('zh-Hant');
});

test('非法 data-locale 值回落简体中文', () => {
  document.documentElement.dataset.locale = 'fr';
  expect(documentLocale()).toBe('zh-Hans');
});
