/**
 * 界面偏好读写：界面层唯一的 `localStorage` 入口（ADR 0049）。
 * 统一降级语义：读不到就用调用方的默认值，写不进只影响本次会话，不把异常抛给渲染。
 * 需要按存储实例测试的模块可以传入 `storage`，不传则取宿主的 `localStorage`。
 */
export type PrefStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function resolveStorage(storage?: PrefStorage | null): PrefStorage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readPref(key: string, storage?: PrefStorage | null): string | null {
  try {
    return resolveStorage(storage)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** 返回是否真的落盘：调用方可以据此决定是否保留会话内状态。 */
export function writePref(key: string, value: string, storage?: PrefStorage | null): boolean {
  try {
    const target = resolveStorage(storage);
    if (!target) return false;
    target.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removePref(key: string, storage?: PrefStorage | null): boolean {
  try {
    const target = resolveStorage(storage);
    if (!target) return true;
    target.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function readJsonPref<T>(
  key: string,
  parse: (value: unknown) => T | null,
  storage?: PrefStorage | null,
): T | null {
  const raw = readPref(key, storage);
  if (raw === null) return null;
  try {
    return parse(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function writeJsonPref(key: string, value: unknown, storage?: PrefStorage | null): boolean {
  try {
    return writePref(key, JSON.stringify(value), storage);
  } catch {
    return false;
  }
}
