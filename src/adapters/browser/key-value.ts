import type { KeyValueStore } from '@ports';

/**
 * localStorage 适配器：只做最小翻译，不吞异常。
 * "隐私模式/配额满时保持内存态"的策略留在 services，避免适配器与服务各吞一半错误、
 * 导致失败后状态被误判为已持久化。
 */
export function createBrowserKeyValueStore(): KeyValueStore {
  return {
    get: (key) => globalThis.localStorage?.getItem(key) ?? null,
    set: (key, value) => {
      globalThis.localStorage?.setItem(key, value);
    },
    remove: (key) => {
      globalThis.localStorage?.removeItem(key);
    },
  };
}

/** 内存实现：测试与无宿主环境使用。 */
export function createMemoryKeyValueStore(
  initial: Readonly<Record<string, string>> = {},
): KeyValueStore {
  const data = new Map(Object.entries(initial));
  return {
    get: (key) => data.get(key) ?? null,
    set: (key, value) => {
      data.set(key, value);
    },
    remove: (key) => {
      data.delete(key);
    },
  };
}
