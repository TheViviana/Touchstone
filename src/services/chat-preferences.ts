/**
 * 对话生成偏好：对齐 AnythingLLM 工作区设置的 Chat Settings / LLM Preference，
 * 只迁移本机 RAG2 + OpenAI 兼容模型架构能实际消费的字段。
 */
import { DEFAULT_LOCALE, translate } from '@kernel';
import type { Locale } from '@kernel';
import type { KeyValueStore } from '@ports';
import { readRawValue, removeRawValue, writeRawValue } from './local-store';

export type ChatMode = 'query' | 'chat';

export interface ChatPreferences {
  /** AnythingLLM Workspace → Chat Settings → Chat Mode：query 严格依据资料；chat 允许通用对话。 */
  chatMode: ChatMode;
  temperature: number;
  maxTokens: number;
  topK: number;
  systemPrompt: string;
  /** AnythingLLM Workspace → Chat Settings → Similarity Threshold（默认 0.25）。 */
  similarityThreshold: number;
  /** AnythingLLM Workspace → Chat Settings → Chat History（默认 20 条；RAG2 桥固定截取最近 6 条）。 */
  historyTurns: number;
  /** AnythingLLM Workspace → Chat Settings → Query Refusal Response；留空使用内置文案。 */
  refusalResponse: string;
  /** AnythingLLM Workspace → Chat Settings → Query Mode Prompt；留空使用内置严格提示词。 */
  queryModePrompt: string;
  /** 拼进提示词的资料上下文最大字符数，避免把全部召回片段无限塞入上下文。 */
  maxContextChars: number;
  /** 单条历史消息保留字符数，控制长对话的上下文占用。 */
  historyCharLimit: number;
}

export const DEFAULT_CHAT_PREFERENCES: ChatPreferences = {
  chatMode: 'query',
  temperature: 0.3,
  maxTokens: 1024,
  topK: 8,
  systemPrompt: '',
  similarityThreshold: 0.25,
  historyTurns: 20,
  refusalResponse: translate(DEFAULT_LOCALE, 'service.chat.refusalResponse'),
  queryModePrompt: '',
  maxContextChars: 6000,
  historyCharLimit: 300,
};

/** 按界面语言取默认对话偏好：未保存过偏好时的拒答文案随语言显示，不改存储格式。 */
export function defaultChatPreferences(locale: Locale = DEFAULT_LOCALE): ChatPreferences {
  return {
    ...DEFAULT_CHAT_PREFERENCES,
    refusalResponse: translate(locale, 'service.chat.refusalResponse'),
  };
}

const KEY = 'touchstone.chat.preferences';
const MIN_TEMPERATURE = 0;
const MAX_TEMPERATURE = 2;
const MIN_TOKENS = 64;
const MAX_TOKENS = 8192;
const MIN_TOPK = 1;
const MAX_TOPK = 20;
const MIN_SIMILARITY = 0;
const MAX_SIMILARITY = 1;
const MIN_HISTORY = 2;
const MAX_HISTORY = 20;
const MIN_CONTEXT_CHARS = 500;
const MAX_CONTEXT_CHARS = 16000;
const MIN_HISTORY_CHARS = 100;
const MAX_HISTORY_CHARS = 2000;

function clamp(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function sanitizeChatPreferences(
  input: Partial<ChatPreferences> | null | undefined,
  locale: Locale = DEFAULT_LOCALE,
): ChatPreferences {
  return {
    chatMode: input?.chatMode === 'chat' ? 'chat' : 'query',
    temperature: clamp(
      input?.temperature,
      DEFAULT_CHAT_PREFERENCES.temperature,
      MIN_TEMPERATURE,
      MAX_TEMPERATURE,
    ),
    maxTokens: Math.round(
      clamp(input?.maxTokens, DEFAULT_CHAT_PREFERENCES.maxTokens, MIN_TOKENS, MAX_TOKENS),
    ),
    topK: Math.round(clamp(input?.topK, DEFAULT_CHAT_PREFERENCES.topK, MIN_TOPK, MAX_TOPK)),
    systemPrompt:
      typeof input?.systemPrompt === 'string' ? input.systemPrompt.trim().slice(0, 4000) : '',
    similarityThreshold: Number(
      clamp(
        input?.similarityThreshold,
        DEFAULT_CHAT_PREFERENCES.similarityThreshold,
        MIN_SIMILARITY,
        MAX_SIMILARITY,
      ).toFixed(3),
    ),
    historyTurns: Math.round(
      clamp(input?.historyTurns, DEFAULT_CHAT_PREFERENCES.historyTurns, MIN_HISTORY, MAX_HISTORY),
    ),
    refusalResponse:
      typeof input?.refusalResponse === 'string'
        ? input.refusalResponse.trim().slice(0, 1000)
        : translate(locale, 'service.chat.refusalResponse'),
    queryModePrompt:
      typeof input?.queryModePrompt === 'string' ? input.queryModePrompt.trim().slice(0, 4000) : '',
    maxContextChars: Math.round(
      clamp(
        input?.maxContextChars,
        DEFAULT_CHAT_PREFERENCES.maxContextChars,
        MIN_CONTEXT_CHARS,
        MAX_CONTEXT_CHARS,
      ),
    ),
    historyCharLimit: Math.round(
      clamp(
        input?.historyCharLimit,
        DEFAULT_CHAT_PREFERENCES.historyCharLimit,
        MIN_HISTORY_CHARS,
        MAX_HISTORY_CHARS,
      ),
    ),
  };
}

/** 聊天页面模型选择（空串表示交给当前检索引擎与默认模型自动选择）。 */
const MODEL_KEY = 'touchstone.chat.model';

export interface ChatPreferencesStore {
  load(): ChatPreferences;
  save(preferences: ChatPreferences): ChatPreferences;
  loadSelectedModel(): string;
  saveSelectedModel(model: string): void;
}

export function createChatPreferences(
  backend: KeyValueStore,
  locale: Locale = DEFAULT_LOCALE,
): ChatPreferencesStore {
  return {
    load(): ChatPreferences {
      try {
        const raw = readRawValue(backend, KEY);
        if (!raw) return defaultChatPreferences(locale);
        return sanitizeChatPreferences(JSON.parse(raw) as Partial<ChatPreferences>, locale);
      } catch {
        return defaultChatPreferences(locale);
      }
    },
    save(preferences: ChatPreferences): ChatPreferences {
      const safe = sanitizeChatPreferences(preferences, locale);
      writeRawValue(backend, KEY, JSON.stringify(safe));
      return safe;
    },
    loadSelectedModel(): string {
      return readRawValue(backend, MODEL_KEY)?.trim() ?? '';
    },
    saveSelectedModel(model: string): void {
      const trimmed = model.trim();
      if (trimmed) writeRawValue(backend, MODEL_KEY, trimmed);
      else removeRawValue(backend, MODEL_KEY);
    },
  };
}
