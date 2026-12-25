/** 翻译偏好：翻译方式与默认目标语言，本地持久化（与阅读偏好同一口径）。 */
import { DEFAULT_TRANSLATE_LANGUAGE, isTranslateLanguage, type TranslateLanguage } from '@kernel';
import type { TranslateMode } from '@services';
import { useEffect, useState } from 'react';
import { readJsonPref, writeJsonPref } from '../settings/prefs';
import type { PrefStorage } from '../settings/prefs';

export interface TranslateSettings {
  readonly mode: TranslateMode;
  readonly targetLang: TranslateLanguage;
}

const KEY = 'touchstone.translate.settings.v1';

export const DEFAULT_TRANSLATE_SETTINGS: TranslateSettings = Object.freeze({
  mode: 'ai',
  targetLang: DEFAULT_TRANSLATE_LANGUAGE,
});

export function loadTranslateSettings(storage?: PrefStorage | null): TranslateSettings {
  return (
    readJsonPref(
      KEY,
      (value) => {
        if (value === null || typeof value !== 'object') return null;
        const record = value as Record<string, unknown>;
        return {
          mode: record.mode === 'online' ? 'online' : 'ai',
          targetLang: isTranslateLanguage(record.targetLang)
            ? record.targetLang
            : DEFAULT_TRANSLATE_SETTINGS.targetLang,
        };
      },
      storage,
    ) ?? DEFAULT_TRANSLATE_SETTINGS
  );
}

export function saveTranslateSettings(
  settings: TranslateSettings,
  storage?: PrefStorage | null,
): void {
  writeJsonPref(KEY, settings, storage);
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
