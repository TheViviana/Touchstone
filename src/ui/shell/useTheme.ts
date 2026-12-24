import { useCallback, useEffect, useState } from 'react';
import {
  applyAppearance,
  setAppearancePreferences,
  useAppearancePreferences,
} from '../settings/preferences';

export type Theme = 'dark' | 'light';

const KEY = 'touchstone.theme';

function initialSystemDark(): boolean {
  try {
    return typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false;
  } catch {
    return false;
  }
}

/** 主题、主色、辅助色与材质统一从外观偏好派生；顶栏按钮只切换浅/深。 */
export function useTheme(): [Theme, () => void] {
  const prefs = useAppearancePreferences();
  const [systemDark, setSystemDark] = useState(initialSystemDark);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    setSystemDark(media.matches);
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, []);

  const resolved: Theme = prefs.theme === 'system' ? (systemDark ? 'dark' : 'light') : prefs.theme;

  useEffect(() => {
    applyAppearance(prefs, resolved);
  }, [prefs, resolved]);

  const toggle = useCallback(() => {
    const next: Theme = resolved === 'dark' ? 'light' : 'dark';
    setAppearancePreferences({ theme: next });
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // 隐私模式无法持久化时仍应用本次主题。
    }
  }, [resolved]);

  return [resolved, toggle];
}
