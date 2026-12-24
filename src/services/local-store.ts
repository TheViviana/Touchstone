/** localStorage 支撑的轻量外部 store：供 useSyncExternalStore 订阅，多组件共享同一份状态。 */
export interface LocalStore<T> {
  subscribe(listener: () => void): () => void;
  get(): T;
  set(value: T): T;
  update(updater: (current: T) => T): T;
}

export function createLocalStore<T>(
  key: string,
  fallback: () => T,
  sanitize: (value: unknown) => T,
): LocalStore<T> {
  const listeners = new Set<() => void>();
  let lastRaw: string | null | undefined;
  let cached = fallback();

  function read(): T {
    let raw: string | null;
    try {
      raw = globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      raw = null;
    }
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
    try {
      const raw = JSON.stringify(safe);
      globalThis.localStorage?.setItem(key, raw);
      lastRaw = raw;
    } catch {
      // 存储不可写时仍在本次会话内保留并通知订阅者。
    }
    cached = safe;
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
