import { afterEach, expect, test, vi } from 'vitest';
import {
  createBrowserKeyValueStore,
  createMemoryKeyValueStore,
} from '../adapters/browser/key-value';
import {
  configureLocalStoreBackend,
  createLocalStore,
  readRawValue,
  removeRawValue,
  writeRawValue,
} from './local-store';

const browser = createBrowserKeyValueStore();

afterEach(() => {
  configureLocalStoreBackend(browser);
  vi.unstubAllGlobals();
});

test('未装配后端时退回内存实现，不触碰宿主 localStorage', async () => {
  vi.resetModules();
  const fresh = await import('./local-store');

  fresh.writeRawValue('k', JSON.stringify('v'));
  expect(fresh.readRawValue('k')).toBe('"v"');

  const store = fresh.createLocalStore(
    'k',
    () => 'fallback',
    (value) => String(value ?? 'fallback'),
  );
  expect(store.get()).toBe('v');

  fresh.removeRawValue('k');
  expect(fresh.readRawValue('k')).toBeNull();

  const memory = createMemoryKeyValueStore({ m: '1' });
  fresh.configureLocalStoreBackend(memory);
  expect(fresh.readRawValue('m')).toBe('1');
  fresh.removeRawValue('m');
  expect(fresh.readRawValue('m')).toBeNull();
});

test('后端抛错时读取退化为 null、写入返回 false，不把异常抛给界面', () => {
  configureLocalStoreBackend({
    get: () => {
      throw new Error('隐私模式不可读');
    },
    set: () => {
      throw new Error('配额已满');
    },
    remove: () => {
      throw new Error('配额已满');
    },
  });

  expect(readRawValue('any')).toBeNull();
  expect(writeRawValue('any', 'value')).toBe(false);
  expect(removeRawValue('any')).toBe(false);

  const store = createLocalStore<number>(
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
  configureLocalStoreBackend(backend);
  const store = createLocalStore<{ name: string }>(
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
  configureLocalStoreBackend(createMemoryKeyValueStore());
  const store = createLocalStore(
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
  configureLocalStoreBackend(createMemoryKeyValueStore());
  const circular: Record<string, unknown> = { name: 'x' };
  circular.self = circular;
  const store = createLocalStore<Record<string, unknown>>(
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
