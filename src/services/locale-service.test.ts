import { createMemoryKeyValueStore } from '@adapters';
import { DEFAULT_LOCALE, LOCALE_STORAGE_KEY } from '@kernel';
import { expect, test } from 'vitest';
import { createLocaleStore } from './locale-service';

test('默认简体：缺失或损坏的存储值一律回落 zh-Hans 且不写盘', () => {
  const empty = createMemoryKeyValueStore();
  expect(createLocaleStore(empty).get()).toBe(DEFAULT_LOCALE);

  const corrupt = createMemoryKeyValueStore({ [LOCALE_STORAGE_KEY]: 'zh-CN' });
  expect(createLocaleStore(corrupt).get()).toBe('zh-Hans');
  expect(corrupt.get(LOCALE_STORAGE_KEY)).toBe('zh-CN');
});

test('set 落盘并通知订阅者，重建 store 后保持所选语言', () => {
  const backend = createMemoryKeyValueStore();
  const store = createLocaleStore(backend);
  let calls = 0;
  const unsubscribe = store.subscribe(() => {
    calls += 1;
  });

  store.set('en');
  expect(store.get()).toBe('en');
  expect(backend.get(LOCALE_STORAGE_KEY)).toBe('en');
  expect(calls).toBe(1);

  store.set('en');
  expect(calls).toBe(1);
  expect(backend.get(LOCALE_STORAGE_KEY)).toBe('en');

  store.set('zh-Hant');
  expect(store.get()).toBe('zh-Hant');
  expect(backend.get(LOCALE_STORAGE_KEY)).toBe('zh-Hant');
  expect(calls).toBe(2);

  expect(createLocaleStore(backend).get()).toBe('zh-Hant');

  store.set('zh-Hans');
  expect(store.get()).toBe('zh-Hans');
  expect(backend.get(LOCALE_STORAGE_KEY)).toBe('zh-Hans');
  expect(createLocaleStore(backend).get()).toBe('zh-Hans');

  unsubscribe();
  store.set('en');
  expect(calls).toBe(3);
});

test('非法值直接忽略，不写盘不通知', () => {
  const backend = createMemoryKeyValueStore();
  const store = createLocaleStore(backend);
  let calls = 0;
  store.subscribe(() => {
    calls += 1;
  });

  store.set('zh-CN' as never);
  store.set('' as never);
  expect(store.get()).toBe('zh-Hans');
  expect(backend.get(LOCALE_STORAGE_KEY)).toBeNull();
  expect(calls).toBe(0);
});

test('backend.set 抛错时内存仍切换且不抛异常，后续可恢复', () => {
  const backend = createMemoryKeyValueStore();
  const originalSet = backend.set;
  backend.set = () => {
    throw new Error('quota');
  };
  const store = createLocaleStore(backend);
  let calls = 0;
  store.subscribe(() => {
    calls += 1;
  });

  expect(() => store.set('en')).not.toThrow();
  expect(store.get()).toBe('en');
  expect(calls).toBe(1);

  backend.set = originalSet;
  store.set('zh-Hans');
  expect(store.get()).toBe('zh-Hans');
  expect(backend.get(LOCALE_STORAGE_KEY)).toBe('zh-Hans');
  expect(calls).toBe(2);
});
