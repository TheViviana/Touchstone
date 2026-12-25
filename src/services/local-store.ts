import type { KeyValueStore } from '@ports';

/** localStorage 支撑的轻量外部 store：供 useSyncExternalStore 订阅，多组件共享同一份状态。 */
export interface LocalStore<T> {
  subscribe(listener: () => void): () => void;
  get(): T;
  set(value: T): T;
  update(updater: (current: T) => T): T;
}

/**
 * 存储后端由组合根注入（桌面/测试都是 localStorage 适配器，测试也可换成内存实现）。
 * 默认内存实现只用于"尚未装配"的场景，保证服务层不直接触碰宿主 API。
 */
const memory = new Map<string, string>();
let backend: KeyValueStore = {
  get: (key) => memory.get(key) ?? null,
  set: (key, value) => {
    memory.set(key, value);
  },
  remove: (key) => {
    memory.delete(key);
  },
};

export function configureLocalStoreBackend(next: KeyValueStore): void {
  backend = next;
}

/** 读取原始字符串；存储不可用或键不存在时返回 null。 */
export function readRawValue(key: string): string | null {
  try {
    return backend.get(key);
  } catch {
    return null;
  }
}

/** 写入原始字符串；返回是否真的落盘（不可写时由调用方保持内存态）。 */
export function writeRawValue(key: string, value: string): boolean {
  try {
    backend.set(key, value);
    return true;
  } catch {
    return false;
  }
}

/** 删除键；返回是否真的删掉（不可写时由调用方保持内存态）。 */
export function removeRawValue(key: string): boolean {
  try {
    backend.remove(key);
    return true;
  } catch {
    return false;
  }
}

export function createLocalStore<T>(
  key: string,
  fallback: () => T,
  sanitize: (value: unknown) => T,
): LocalStore<T> {
  const listeners = new Set<() => void>();
  let lastRaw: string | null | undefined;
  let cached = fallback();
  /** 上次写盘失败（隐私模式/配额满）：此后读取一律返回会话内的值，直到再次写盘成功。 */
  let sessionOnly = false;

  function read(): T {
    if (sessionOnly) return cached;
    const raw = readRawValue(key);
    if (raw !== lastRaw) {
      lastRaw = raw;
      if (raw === null) {
        cached = fallback();
      } else {
        try {
          cached = sanitize(JSON.parse(raw) as unknown);
        } catch {
          cached = fallback();
        }
      }
    }
    return cached;
  }

  function write(value: T): T {
    const safe = sanitize(value);
    cached = safe;
    try {
      const raw = JSON.stringify(safe);
      // 只有真正落盘才更新 lastRaw；写失败时转为会话态，避免把内存值当成已持久化。
      if (writeRawValue(key, raw)) {
        lastRaw = raw;
        sessionOnly = false;
      } else {
        sessionOnly = true;
      }
    } catch {
      sessionOnly = true;
    }
    for (const listener of listeners) listener();
    return safe;
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get: read,
    set: write,
    update(updater) {
      return write(updater(read()));
    },
  };
}
