import { afterEach, expect, test, vi } from 'vitest';
import { createBrowserKeyValueStore } from '../adapters/browser/key-value';
import {
  DEFAULT_CHAT_PREFERENCES,
  createChatPreferences,
  defaultChatPreferences,
  sanitizeChatPreferences,
} from './chat-preferences';

const prefs = createChatPreferences(createBrowserKeyValueStore());

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

test('生成偏好规范化范围并读写本机存储', () => {
  expect(
    sanitizeChatPreferences({
      temperature: 9,
      maxTokens: 1,
      topK: 99,
      systemPrompt: '  x  ',
      similarityThreshold: 9,
      historyTurns: 99,
      refusalResponse: '  请说明资料不足  ',
    }),
  ).toEqual({
    chatMode: 'query',
    temperature: 2,
    maxTokens: 64,
    topK: 20,
    systemPrompt: 'x',
    similarityThreshold: 1,
    historyTurns: 20,
    refusalResponse: '请说明资料不足',
    queryModePrompt: '',
    maxContextChars: 6000,
    historyCharLimit: 300,
  });
  expect(
    sanitizeChatPreferences({
      similarityThreshold: -1,
      historyTurns: 0,
      refusalResponse: 1 as unknown as string,
    }),
  ).toMatchObject({
    similarityThreshold: 0,
    historyTurns: 2,
    refusalResponse: DEFAULT_CHAT_PREFERENCES.refusalResponse,
  });
  expect(
    sanitizeChatPreferences({ temperature: Number.NaN, maxTokens: 'abc' as unknown as number }),
  ).toEqual(DEFAULT_CHAT_PREFERENCES);
  const saved = prefs.save({
    ...DEFAULT_CHAT_PREFERENCES,
    temperature: 0.7,
    maxTokens: 2048,
    topK: 12,
    systemPrompt: '提示',
  });
  expect(saved.maxTokens).toBe(2048);
  expect(prefs.load()).toEqual(saved);
});

test('损坏 JSON 或存储不可用时回落默认；模型选择可保存清除', () => {
  window.localStorage.setItem('touchstone.chat.preferences', '{bad');
  expect(prefs.load()).toEqual(DEFAULT_CHAT_PREFERENCES);

  prefs.saveSelectedModel('qwen3');
  expect(prefs.loadSelectedModel()).toBe('qwen3');
  prefs.saveSelectedModel('  ');
  expect(prefs.loadSelectedModel()).toBe('');

  const broken = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
    removeItem: () => {
      throw new Error('blocked');
    },
  };
  vi.stubGlobal('localStorage', broken);
  expect(prefs.load()).toEqual(DEFAULT_CHAT_PREFERENCES);
  expect(prefs.save(DEFAULT_CHAT_PREFERENCES).temperature).toBe(0.3);
  expect(prefs.loadSelectedModel()).toBe('');
  expect(() => prefs.saveSelectedModel('m')).not.toThrow();
  vi.unstubAllGlobals();
});

test('未保存偏好或缺拒答文案时按语言给默认拒答，自定义拒答保存后不被覆盖', () => {
  const englishRefusal = 'The reference material does not contain a clear basis for this question.';
  const en = createChatPreferences(createBrowserKeyValueStore(), 'en');
  expect(en.load().refusalResponse).toBe(englishRefusal);
  expect(defaultChatPreferences('en')).toEqual({
    ...DEFAULT_CHAT_PREFERENCES,
    refusalResponse: englishRefusal,
  });
  expect(sanitizeChatPreferences({}, 'en').refusalResponse).toBe(englishRefusal);
  expect(sanitizeChatPreferences({}, 'zh-Hans').refusalResponse).toBe(
    DEFAULT_CHAT_PREFERENCES.refusalResponse,
  );

  en.save({ ...DEFAULT_CHAT_PREFERENCES, refusalResponse: '自定义拒答' });
  expect(en.load().refusalResponse).toBe('自定义拒答');
});
