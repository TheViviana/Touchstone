import {
  DEFAULT_CHAT_PREFERENCES,
  loadChatPreferences,
  saveChatPreferences,
  type ChatPreferences,
} from '@services';
import { useState } from 'react';

export interface ChatPrefsFormState {
  prefs: ChatPreferences;
  draft: ChatPreferences;
  dirty: boolean;
  savedAt: string | null;
  setTemperature(value: number): void;
  setMaxTokens(value: number): void;
  setTopK(value: number): void;
  setSystemPrompt(value: string): void;
  setSimilarityThreshold(value: number): void;
  setHistoryTurns(value: number): void;
  setRefusalResponse(value: string): void;
  save(): void;
  reset(): void;
}

/** AnythingLLM 风格的生成参数表单：默认最优值，可手动改，保存到本机偏好。 */
export function useChatPrefsForm(): ChatPrefsFormState {
  const [prefs, setPrefs] = useState<ChatPreferences>(() => loadChatPreferences());
  const [draft, setDraft] = useState<ChatPreferences>(prefs);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const dirty =
    draft.temperature !== prefs.temperature ||
    draft.maxTokens !== prefs.maxTokens ||
    draft.topK !== prefs.topK ||
    draft.systemPrompt !== prefs.systemPrompt ||
    draft.similarityThreshold !== prefs.similarityThreshold ||
    draft.historyTurns !== prefs.historyTurns ||
    draft.refusalResponse !== prefs.refusalResponse;

  return {
    prefs,
    draft,
    dirty,
    savedAt,
    setTemperature: (temperature) => setDraft((current) => ({ ...current, temperature })),
    setMaxTokens: (maxTokens) => setDraft((current) => ({ ...current, maxTokens })),
    setTopK: (topK) => setDraft((current) => ({ ...current, topK })),
    setSystemPrompt: (systemPrompt) => setDraft((current) => ({ ...current, systemPrompt })),
    setSimilarityThreshold: (similarityThreshold) =>
      setDraft((current) => ({ ...current, similarityThreshold })),
    setHistoryTurns: (historyTurns) => setDraft((current) => ({ ...current, historyTurns })),
    setRefusalResponse: (refusalResponse) =>
      setDraft((current) => ({ ...current, refusalResponse })),
    save() {
      const saved = saveChatPreferences(draft);
      setPrefs(saved);
      setDraft(saved);
      setSavedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    },
    reset() {
      const defaults = { ...DEFAULT_CHAT_PREFERENCES };
      setDraft(defaults);
      const saved = saveChatPreferences(defaults);
      setPrefs(saved);
      setSavedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    },
  };
}
