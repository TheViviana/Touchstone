import { afterEach, expect, test, vi } from 'vitest';
import {
  DEFAULT_CHAT_PREFERENCES,
  loadChatPreferences,
  loadSelectedChatModel,
  sanitizeChatPreferences,
  saveChatPreferences,
  saveSelectedChatModel,
} from './chat-preferences';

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
  const saved = saveChatPreferences({
    ...DEFAULT_CHAT_PREFERENCES,
    temperature: 0.7,
    maxTokens: 2048,
    topK: 12,
    systemPrompt: '提示',
  });
  expect(saved.maxTokens).toBe(2048);
  expect(loadChatPreferences()).toEqual(saved);
});

test('损坏 JSON 或存储不可用时回落默认；模型选择可保存清除', () => {
  window.localStorage.setItem('touchstone.chat.preferences', '{bad');
  expect(loadChatPreferences()).toEqual(DEFAULT_CHAT_PREFERENCES);

  saveSelectedChatModel('qwen3');
  expect(loadSelectedChatModel()).toBe('qwen3');
  saveSelectedChatModel('  ');
  expect(loadSelectedChatModel()).toBe('');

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
  expect(loadChatPreferences()).toEqual(DEFAULT_CHAT_PREFERENCES);
  expect(saveChatPreferences(DEFAULT_CHAT_PREFERENCES).temperature).toBe(0.3);
  expect(loadSelectedChatModel()).toBe('');
  expect(() => saveSelectedChatModel('m')).not.toThrow();
  vi.unstubAllGlobals();
});
