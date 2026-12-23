import { renderHook, act } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import {
  DEFAULT_TRANSLATE_SETTINGS,
  loadTranslateSettings,
  saveTranslateSettings,
  useTranslateSettings,
} from './translate-settings';

beforeEach(() => {
  window.localStorage.clear();
});

test('没有存储时回落默认值：AI 翻译 + 中文', () => {
  expect(loadTranslateSettings()).toEqual(DEFAULT_TRANSLATE_SETTINGS);
});

test('保存后可读回，非法字段回落默认值', () => {
  saveTranslateSettings({ mode: 'online', targetLang: '英文' });
  expect(loadTranslateSettings()).toEqual({ mode: 'online', targetLang: '英文' });

  window.localStorage.setItem(
    'touchstone.translate.settings.v1',
    JSON.stringify({ mode: 'weird', targetLang: '世界语' }),
  );
  expect(loadTranslateSettings()).toEqual(DEFAULT_TRANSLATE_SETTINGS);

  window.localStorage.setItem('touchstone.translate.settings.v1', '{broken');
  expect(loadTranslateSettings()).toEqual(DEFAULT_TRANSLATE_SETTINGS);
});

test('存储不可用时读写都安全空转', () => {
  expect(loadTranslateSettings(null)).toEqual(DEFAULT_TRANSLATE_SETTINGS);
  expect(() => saveTranslateSettings(DEFAULT_TRANSLATE_SETTINGS, null)).not.toThrow();
});

test('useTranslateSettings 改动立即落盘', () => {
  const { result } = renderHook(() => useTranslateSettings());
  expect(result.current[0].mode).toBe('ai');
  act(() => result.current[1]({ mode: 'online' }));
  expect(result.current[0].mode).toBe('online');
  expect(loadTranslateSettings().mode).toBe('online');
  act(() => result.current[1]({ targetLang: '日文' }));
  expect(loadTranslateSettings().targetLang).toBe('日文');
});
