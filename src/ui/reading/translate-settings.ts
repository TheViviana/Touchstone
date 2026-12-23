/** 翻译偏好：翻译方式与默认目标语言，本地持久化（与阅读偏好同一口径）。 */
import { DEFAULT_TRANSLATE_LANGUAGE, isTranslateLanguage, type TranslateLanguage } from '@kernel';
import type { TranslateMode } from '@services';
import { useEffect, useState } from 'react';

export interface TranslateSettings {
  readonly mode: TranslateMode;
  readonly targetLang: TranslateLanguage;
}

const KEY = 'touchstone.translate.settings.v1';

export const DEFAULT_TRANSLATE_SETTINGS: TranslateSettings = Object.freeze({
  mode: 'ai',
  targetLang: DEFAULT_TRANSLATE_LANGUAGE,
});

function defaultStorage(): Storage | null {
  return typeof window === 'undefined' ? null : window.localStorage;
}

export function loadTranslateSettings(storage?: Storage | null): TranslateSettings {
  const target = storage ?? defaultStorage();
  if (target === null) return DEFAULT_TRANSLATE_SETTINGS;
  try {
    const raw = target.getItem(KEY);
    if (raw === null) return DEFAULT_TRANSLATE_SETTINGS;
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object') return DEFAULT_TRANSLATE_SETTINGS;
    const record = parsed as Record<string, unknown>;
    return {
      mode: record.mode === 'online' ? 'online' : 'ai',
      targetLang: isTranslateLanguage(record.targetLang)
        ? record.targetLang
        : DEFAULT_TRANSLATE_SETTINGS.targetLang,
    };
  } catch {
    return DEFAULT_TRANSLATE_SETTINGS;
  }
}

export function saveTranslateSettings(settings: TranslateSettings, storage?: Storage | null): void {
  const target = storage ?? defaultStorage();
  if (target === null) return;
  try {
    target.setItem(KEY, JSON.stringify(settings));
  } catch {
    // 本地存储不可用时仅本次生效，不阻断翻译。
  }
}

/** 设置面板用：改动即落盘，工作台每次开始翻译时重新读取。 */
export function useTranslateSettings(): [
  TranslateSettings,
  (patch: Partial<TranslateSettings>) => void,
] {
  const [settings, setSettings] = useState<TranslateSettings>(loadTranslateSettings);

  useEffect(() => {
    saveTranslateSettings(settings);
  }, [settings]);

  return [settings, (patch) => setSettings((current) => ({ ...current, ...patch }))];
}
