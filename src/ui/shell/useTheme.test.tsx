import { renderHook, act } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { useTheme } from './useTheme';

beforeEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

test('默认浅色，切换后写入根节点与本地存储', () => {
  const { result } = renderHook(() => useTheme());
  expect(result.current[0]).toBe('light');
  expect(document.documentElement.dataset.theme).toBe('light');

  act(() => result.current[1]());
  expect(result.current[0]).toBe('dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(window.localStorage.getItem('touchstone.theme')).toBe('dark');
});

test('读取已保存的浅色偏好', () => {
  window.localStorage.setItem('touchstone.theme', 'light');
  const { result } = renderHook(() => useTheme());
  expect(result.current[0]).toBe('light');
});

test('无存储偏好时沿用根节点深色，并可切换回浅色', () => {
  document.documentElement.dataset.theme = 'dark';
  const { result } = renderHook(() => useTheme());
  expect(result.current[0]).toBe('dark');

  act(() => result.current[1]());
  expect(result.current[0]).toBe('light');
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(window.localStorage.getItem('touchstone.theme')).toBe('light');
});
