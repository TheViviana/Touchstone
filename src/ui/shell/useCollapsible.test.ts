import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { useCollapsible } from './useCollapsible';

beforeEach(() => {
  window.localStorage.clear();
});

test('默认展开，切换后写入本地存储', () => {
  const { result } = renderHook(() => useCollapsible('touchstone.test.panel'));
  expect(result.current.collapsed).toBe(false);

  act(() => result.current.toggle());
  expect(result.current.collapsed).toBe(true);
  expect(window.localStorage.getItem('touchstone.test.panel')).toBe('collapsed');
});

test('读取已保存的折叠偏好', () => {
  window.localStorage.setItem('touchstone.test.panel', 'collapsed');
  const { result } = renderHook(() => useCollapsible('touchstone.test.panel'));
  expect(result.current.collapsed).toBe(true);
});
