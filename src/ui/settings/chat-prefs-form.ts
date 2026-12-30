import { intlLocale } from '@kernel';
import type { Locale } from '@kernel';
import { DEFAULT_CHAT_PREFERENCES } from '@services';
import type { ChatPreferences } from '@services';
import { useState } from 'react';
import { useServices } from '../shell/services-context';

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
  save(): void;
  reset(): void;
}

/** AnythingLLM 风格的生成参数表单：默认最优值，可手动改，保存到本机偏好。 */
export function useChatPrefsForm(locale: Locale = 'zh-Hans'): ChatPrefsFormState {
  const { chatPreferences } = useServices();
  const [prefs, setPrefs] = useState<ChatPreferences>(() => chatPreferences.load());
  const [draft, setDraft] = useState<ChatPreferences>(prefs);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const dirty =
    draft.chatMode !== prefs.chatMode ||
    draft.temperature !== prefs.temperature ||
    draft.maxTokens !== prefs.maxTokens ||
    draft.topK !== prefs.topK ||
    draft.systemPrompt !== prefs.systemPrompt ||
    draft.similarityThreshold !== prefs.similarityThreshold ||
    draft.historyTurns !== prefs.historyTurns ||
    draft.refusalResponse !== prefs.refusalResponse ||
    draft.queryModePrompt !== prefs.queryModePrompt ||
    draft.maxContextChars !== prefs.maxContextChars ||
    draft.historyCharLimit !== prefs.historyCharLimit;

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
      const saved = chatPreferences.save(draft);
      setPrefs(saved);
      setDraft(saved);
      setSavedAt(new Date().toLocaleTimeString(intlLocale(locale), { hour12: false }));
    },
    reset() {
      const defaults = { ...DEFAULT_CHAT_PREFERENCES };
      setDraft(defaults);
      const saved = chatPreferences.save(defaults);
      setPrefs(saved);
      setSavedAt(new Date().toLocaleTimeString(intlLocale(locale), { hour12: false }));
    },
  };
}
