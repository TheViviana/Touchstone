import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { useReadingPrefs } from './useReadingPrefs';

const KEY = 'touchstone.reading';

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

test('没有本地记录时用默认值', () => {
  const { result } = renderHook(() => useReadingPrefs());
  expect(result.current[0]).toEqual({ fontSize: 15, serif: false, wide: false });
});

test('字号越界被裁剪，布尔项只认真 true', () => {
  window.localStorage.setItem(KEY, JSON.stringify({ fontSize: 99, serif: 'yes', wide: true }));
  const { result } = renderHook(() => useReadingPrefs());

  expect(result.current[0]).toEqual({ fontSize: 22, serif: false, wide: true });

  act(() => result.current[1]({ fontSize: 2 }));
  expect(result.current[0].fontSize).toBe(2);
  expect(JSON.parse(window.localStorage.getItem(KEY) ?? '{}').fontSize).toBe(2);
});

test('损坏的本地记录回退默认值，写入失败也不影响读取', () => {
  window.localStorage.setItem(KEY, '{oops');
  expect(renderHook(() => useReadingPrefs()).result.current[0].fontSize).toBe(15);

  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });
  const { result } = renderHook(() => useReadingPrefs());
  act(() => result.current[1]({ serif: true }));
  expect(result.current[0].serif).toBe(true);
});
