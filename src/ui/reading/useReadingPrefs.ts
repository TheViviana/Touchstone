import { useEffect, useState } from 'react';

export interface ReadingPrefs {
  fontSize: number;
  serif: boolean;
  wide: boolean;
}

const KEY = 'touchstone.reading';
const DEFAULTS: ReadingPrefs = { fontSize: 15, serif: false, wide: false };

function read(): ReadingPrefs {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<ReadingPrefs>;
    return {
      fontSize:
        typeof parsed.fontSize === 'number' ? Math.min(22, Math.max(12, parsed.fontSize)) : 15,
      serif: parsed.serif === true,
      wide: parsed.wide === true,
    };
  } catch {
    return DEFAULTS;
  }
}

export function useReadingPrefs(): [ReadingPrefs, (patch: Partial<ReadingPrefs>) => void] {
  const [prefs, setPrefs] = useState<ReadingPrefs>(read);

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      // 隐私模式下写入失败不影响阅读。
    }
  }, [prefs]);

  return [prefs, (patch) => setPrefs((current) => ({ ...current, ...patch }))];
}
