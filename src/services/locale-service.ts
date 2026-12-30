/**
 * 界面语言状态（ADR 0094）：唯一写入口，经注入的 KeyValueStore 落盘 `touchstone.locale`。
 * 缺失或损坏一律回落 zh-Hans（不写盘）；写盘失败吞掉异常，会话内仍生效。
 */
import { DEFAULT_LOCALE, LOCALE_STORAGE_KEY, parseLocale } from '@kernel';
import type { Locale } from '@kernel';
import type { KeyValueStore } from '@ports';
import { readRawValue, writeRawValue } from './local-store';

export interface LocaleStore {
  /** 稳定快照：同值同引用（Locale 为字符串），供 useSyncExternalStore 订阅。 */
  get(): Locale;
  /** 唯一写入口：非法值忽略；同值不写盘不通知；先更新内存并通知，再落盘。 */
  set(locale: Locale): void;
  subscribe(listener: () => void): () => void;
}

export function createLocaleStore(backend: KeyValueStore): LocaleStore {
  const listeners = new Set<() => void>();
  let current: Locale = parseLocale(readRawValue(backend, LOCALE_STORAGE_KEY)) ?? DEFAULT_LOCALE;

  return {
    get(): Locale {
      return current;
    },
    set(locale: Locale): void {
      const next = parseLocale(locale);
      if (!next || next === current) return;
      current = next;
      for (const listener of listeners) listener();
      writeRawValue(backend, LOCALE_STORAGE_KEY, next);
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
