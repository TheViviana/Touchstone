import { DEFAULT_LOCALE, htmlLang, translate } from '@kernel';
import type { Locale, MessageKey } from '@kernel';
import type { LocaleStore } from '@services';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from 'react';
import type { ReactNode } from 'react';

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => undefined,
});

export function LocaleProvider({ store, children }: { store: LocaleStore; children: ReactNode }) {
  const locale = useSyncExternalStore(store.subscribe, store.get, store.get);
  useEffect(() => {
    document.documentElement.lang = htmlLang(locale);
    document.documentElement.dataset.locale = locale;
  }, [locale]);
  const setLocale = useCallback((next: Locale) => store.set(next), [store]);
  const value = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext).locale;
}

export function useSetLocale(): (locale: Locale) => void {
  return useContext(LocaleContext).setLocale;
}

export function useT(): (
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
) => string {
  const locale = useLocale();
  return useMemo(
    () => (key: MessageKey, params?: Readonly<Record<string, string | number>>) =>
      translate(locale, key, params),
    [locale],
  );
}
