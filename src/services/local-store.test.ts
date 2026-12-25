import { afterEach, expect, test, vi } from 'vitest';
import {
  createBrowserKeyValueStore,
  createMemoryKeyValueStore,
} from '../adapters/browser/key-value';
import { createLocalStore, readRawValue, removeRawValue, writeRawValue } from './local-store';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('后端由调用方注入：读写删都只作用于传入实例', () => {
  const memory = createMemoryKeyValueStore();

  expect(writeRawValue(memory, 'k', JSON.stringify('v'))).toBe(true);
  expect(readRawValue(memory, 'k')).toBe('"v"');

  const store = createLocalStore(
    memory,
    'k',
    () => 'fallback',
    (value) => String(value ?? 'fallback'),
  );
  expect(store.get()).toBe('v');

  expect(removeRawValue(memory, 'k')).toBe(true);
  expect(readRawValue(memory, 'k')).toBeNull();
  expect(store.get()).toBe('fallback');
});

test('后端抛错时读取退化为 null、写入返回 false，不把异常抛给界面', () => {
  const broken = {
    get: () => {
      throw new Error('隐私模式不可读');
    },
    set: () => {
      throw new Error('配额已满');
    },
    remove: () => {
      throw new Error('配额已满');
    },
  };

  expect(readRawValue(broken, 'any')).toBeNull();
  expect(writeRawValue(broken, 'any', 'value')).toBe(false);
  expect(removeRawValue(broken, 'any')).toBe(false);

  const store = createLocalStore<number>(
    broken,
    'any',
    () => 1,
    (value) => Number(value) || 1,
  );
  expect(store.get()).toBe(1);
  expect(store.set(5)).toBe(5);
  // 写盘失败后仍在本次会话内返回新值，而不是悄悄回退成默认值。
  expect(store.get()).toBe(5);
});

test('存储里是坏 JSON 时回退默认值，成功后恢复正常读取', () => {
  const backend = createMemoryKeyValueStore({ broken: '{oops' });
  const store = createLocalStore<{ name: string }>(
    backend,
    'broken',
    () => ({ name: '默认' }),
    (value) => ({
      name:
        typeof (value as { name?: unknown })?.name === 'string'
          ? (value as { name: string }).name
          : '默认',
    }),
  );

  expect(store.get()).toEqual({ name: '默认' });
  store.set({ name: '自定义' });
  expect(store.get()).toEqual({ name: '自定义' });
  expect(backend.get('broken')).toBe('{"name":"自定义"}');
});

test('订阅者在写入时收到通知，取消订阅后不再收到', () => {
  const store = createLocalStore(
    createMemoryKeyValueStore(),
    'topic',
    () => 0,
    (value) => Number(value) || 0,
  );
  const listener = vi.fn();
  const unsubscribe = store.subscribe(listener);

  store.update((current) => current + 1);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(store.get()).toBe(1);

  unsubscribe();
  store.set(9);
  expect(listener).toHaveBeenCalledTimes(1);
});

test('无法序列化的值不抛异常，本次会话仍可读回', () => {
  const circular: Record<string, unknown> = { name: 'x' };
  circular.self = circular;
  const store = createLocalStore<Record<string, unknown>>(
    createMemoryKeyValueStore(),
    'circular',
    () => ({}),
    (value) =>
      typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {},
  );

  expect(() => store.set(circular)).not.toThrow();
  expect(store.get()).toBe(circular);
});

test('宿主没有 localStorage 时适配器读写都安全降级', () => {
  vi.stubGlobal('localStorage', undefined);
  const store = createBrowserKeyValueStore();

  expect(store.get('k')).toBeNull();
  expect(() => store.set('k', 'v')).not.toThrow();
});
