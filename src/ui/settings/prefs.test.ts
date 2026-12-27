import { afterEach, expect, test, vi } from 'vitest';
import type { PrefStorage } from './prefs';
import {
  clearOnboardingPref,
  readJsonPref,
  readOnboardingPref,
  readPref,
  readStartupUpdateCheck,
  removePref,
  writeJsonPref,
  writeOnboardingPref,
  writePref,
  writeStartupUpdateCheck,
} from './prefs';

function fakeStorage(initial: Record<string, string> = {}): PrefStorage & {
  items: Map<string, string>;
} {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('读写删走传入的存储实例，未写入时读出 null', () => {
  const storage = fakeStorage();
  expect(readPref('k', storage)).toBeNull();
  expect(writePref('k', 'v', storage)).toBe(true);
  expect(readPref('k', storage)).toBe('v');
  expect(removePref('k', storage)).toBe(true);
  expect(readPref('k', storage)).toBeNull();
});

test('没有可用存储时读写都安全降级', () => {
  vi.stubGlobal('localStorage', undefined);
  expect(readPref('k')).toBeNull();
  expect(writePref('k', 'v')).toBe(false);
  // 没有存储时删除视为已完成：调用方不需要为了「本来就没有」再兜底。
  expect(removePref('k')).toBe(true);
});

test('存储抛错时读退化为 null、写与删返回 false，不把异常抛给渲染', () => {
  const broken: PrefStorage = {
    getItem: () => {
      throw new Error('隐私模式');
    },
    setItem: () => {
      throw new Error('配额已满');
    },
    removeItem: () => {
      throw new Error('配额已满');
    },
  };
  expect(readPref('k', broken)).toBeNull();
  expect(writePref('k', 'v', broken)).toBe(false);
  expect(removePref('k', broken)).toBe(false);
});

test('宿主 localStorage 读取本身抛错时也不影响渲染', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('blocked');
    },
  });
  expect(readPref('k')).toBeNull();
});

test('JSON 偏好：正常解析、缺失与坏数据的回退', () => {
  const storage = fakeStorage();
  expect(readJsonPref('j', (value) => value as string, storage)).toBeNull();

  expect(writeJsonPref('j', { a: 1 }, storage)).toBe(true);
  expect(readJsonPref('j', (value) => value as { a: number }, storage)).toEqual({ a: 1 });

  storage.items.set('j', '{bad');
  expect(readJsonPref('j', (value) => value as string, storage)).toBeNull();

  // 解析函数返回 null 表示「结构不合法」，调用方拿到的是可空结果而不是异常。
  expect(readJsonPref('j', () => null, fakeStorage({ j: '1' }))).toBeNull();
});

test('JSON 偏好无法序列化时返回 false', () => {
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  expect(writeJsonPref('j', circular, fakeStorage())).toBe(false);
});

test('启动时检查更新偏好默认关，读写走界面层 prefs 存储', () => {
  const storage = fakeStorage();
  expect(readStartupUpdateCheck(storage)).toBe(false);
  expect(writeStartupUpdateCheck(true, storage)).toBe(true);
  expect(storage.items.get('touchstone.update.startupCheck')).toBe('1');
  expect(readStartupUpdateCheck(storage)).toBe(true);
  expect(writeStartupUpdateCheck(false, storage)).toBe(true);
  expect(readStartupUpdateCheck(storage)).toBe(false);
  const broken: PrefStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('blocked');
    },
    removeItem: () => undefined,
  };
  expect(writeStartupUpdateCheck(true, broken)).toBe(false);
});

test('首次配置向导偏好：默认未设置，写 done/skipped 后可读，清除后回到未完成，坏值按未完成', () => {
  const storage = fakeStorage();
  expect(readOnboardingPref(storage)).toBeNull();
  expect(writeOnboardingPref('skipped', storage)).toBe(true);
  expect(storage.items.get('touchstone.onboarding')).toBe('skipped');
  expect(readOnboardingPref(storage)).toBe('skipped');
  expect(writeOnboardingPref('done', storage)).toBe(true);
  expect(readOnboardingPref(storage)).toBe('done');
  expect(clearOnboardingPref(storage)).toBe(true);
  expect(readOnboardingPref(storage)).toBeNull();
  expect(storage.items.has('touchstone.onboarding')).toBe(false);
  storage.items.set('touchstone.onboarding', 'broken');
  expect(readOnboardingPref(storage)).toBeNull();
  expect(writeOnboardingPref('done', null)).toBe(false);
});
