import { intlLocale } from '@kernel';
import type { Locale } from '@kernel';
import { DEFAULT_CHAT_PREFERENCES } from '@services';
import type { ChatPreferences } from '@services';
import { useState } from 'react';
import { useServices } from '../shell/services-context';
import { useDraftState } from './SettingsDrafts';

export type ChatPrefsScope = 'generation' | 'system';

type GenerationField =
  | 'chatMode'
  | 'temperature'
  | 'maxTokens'
  | 'topK'
  | 'similarityThreshold'
  | 'historyTurns'
  | 'maxContextChars'
  | 'historyCharLimit';
type SystemField = 'systemPrompt' | 'queryModePrompt' | 'refusalResponse';

const SCOPE_FIELDS: Readonly<Record<ChatPrefsScope, readonly (keyof ChatPreferences)[]>> = {
  generation: [
    'chatMode',
    'temperature',
    'maxTokens',
    'topK',
    'similarityThreshold',
    'historyTurns',
    'maxContextChars',
    'historyCharLimit',
  ],
  system: ['systemPrompt', 'queryModePrompt', 'refusalResponse'],
};

const SCOPE_DRAFT_KEYS: Readonly<Record<ChatPrefsScope, string>> = {
  generation: 'settings.chatPrefs.generationDraft',
  system: 'settings.chatPrefs.systemDraft',
};

function pickScope(source: ChatPreferences, scope: ChatPrefsScope): Partial<ChatPreferences> {
  const picked: Partial<ChatPreferences> = {};
  for (const field of SCOPE_FIELDS[scope]) {
    (picked as Record<string, unknown>)[field] = source[field];
  }
  return picked;
}

function resetScope(
  current: ChatPreferences,
  scope: ChatPrefsScope,
  defaults: ChatPreferences,
): ChatPreferences {
  if (scope === 'generation') {
    return {
      ...current,
      chatMode: DEFAULT_CHAT_PREFERENCES.chatMode,
      temperature: DEFAULT_CHAT_PREFERENCES.temperature,
      maxTokens: DEFAULT_CHAT_PREFERENCES.maxTokens,
      topK: DEFAULT_CHAT_PREFERENCES.topK,
      similarityThreshold: DEFAULT_CHAT_PREFERENCES.similarityThreshold,
      historyTurns: DEFAULT_CHAT_PREFERENCES.historyTurns,
      maxContextChars: DEFAULT_CHAT_PREFERENCES.maxContextChars,
      historyCharLimit: DEFAULT_CHAT_PREFERENCES.historyCharLimit,
    };
  }
  return {
    ...current,
    systemPrompt: defaults.systemPrompt,
    queryModePrompt: defaults.queryModePrompt,
    refusalResponse: defaults.refusalResponse,
  };
}

export interface ChatPrefsFormState {
  prefs: ChatPreferences;
  draft: ChatPreferences;
  dirty: boolean;
  savedAt: string | null;
  setChatMode(value: ChatPreferences['chatMode']): void;
  setTemperature(value: number): void;
  setMaxTokens(value: number): void;
  setTopK(value: number): void;
  setSystemPrompt(value: string): void;
  setSimilarityThreshold(value: number): void;
  setHistoryTurns(value: number): void;
  setRefusalResponse(value: string): void;
  setQueryModePrompt(value: string): void;
  setMaxContextChars(value: number): void;
  setHistoryCharLimit(value: number): void;
  /** 保存当前作用域字段并返回保存时间（HH:mm:ss），供组合保存栏展示。 */
  save(): string;
  /** 放弃当前作用域草稿，恢复到最后一次保存的值。 */
  discard(): void;
  reset(): void;
}

/**
 * 对话偏好表单：按作用域拆成「生成参数」与「系统提示词」两份会话草稿，
 * 各自比较脏状态与保存，保存时只合并本作用域字段，避免一处改动静默覆盖另一处。
 */
export function useChatPrefsForm(
  locale: Locale = 'zh-Hans',
  scope: ChatPrefsScope = 'generation',
): ChatPrefsFormState {
  const { chatPreferences } = useServices();
  const [prefs, setPrefs] = useState<ChatPreferences>(() => chatPreferences.load());
  const [draft, setDraft] = useDraftState<ChatPreferences>(SCOPE_DRAFT_KEYS[scope], () => prefs);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const fields = SCOPE_FIELDS[scope];
  const dirty = fields.some((field) => draft[field] !== prefs[field]);

  return {
    prefs,
    draft,
    dirty,
    savedAt,
    setChatMode: (chatMode) => setDraft((current) => ({ ...current, chatMode })),
    setTemperature: (temperature) => setDraft((current) => ({ ...current, temperature })),
    setMaxTokens: (maxTokens) => setDraft((current) => ({ ...current, maxTokens })),
    setTopK: (topK) => setDraft((current) => ({ ...current, topK })),
    setSystemPrompt: (systemPrompt) => setDraft((current) => ({ ...current, systemPrompt })),
    setSimilarityThreshold: (similarityThreshold) =>
      setDraft((current) => ({ ...current, similarityThreshold })),
    setHistoryTurns: (historyTurns) => setDraft((current) => ({ ...current, historyTurns })),
    setRefusalResponse: (refusalResponse) =>
      setDraft((current) => ({ ...current, refusalResponse })),
    setQueryModePrompt: (queryModePrompt) =>
      setDraft((current) => ({ ...current, queryModePrompt })),
    setMaxContextChars: (maxContextChars) =>
      setDraft((current) => ({ ...current, maxContextChars })),
    setHistoryCharLimit: (historyCharLimit) =>
      setDraft((current) => ({ ...current, historyCharLimit })),
    save() {
      const latest = chatPreferences.load();
      const merged = { ...latest, ...pickScope(draft, scope) };
      const saved = chatPreferences.save(merged);
      const time = new Date().toLocaleTimeString(intlLocale(locale), { hour12: false });
      setPrefs(saved);
      setDraft(saved);
      setSavedAt(time);
      return time;
    },
    discard() {
      const latest = chatPreferences.load();
      setPrefs(latest);
      setDraft(latest);
      setSavedAt(null);
    },
    reset() {
      setDraft((current) => resetScope(current, scope, DEFAULT_CHAT_PREFERENCES));
    },
  };
}

export type { GenerationField, SystemField };
