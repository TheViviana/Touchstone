import { afterEach, expect, test } from 'vitest';
import { STATUS_LABEL, VERDICT_LABEL, VIEW_KEY, initialView } from './workspace-meta';

afterEach(() => {
  window.localStorage.clear();
});

test('initialView 读取合法视图，非法值或缺省回到 edit', () => {
  expect(initialView()).toBe('edit');
  window.localStorage.setItem(VIEW_KEY, 'read');
  expect(initialView()).toBe('read');
  window.localStorage.setItem(VIEW_KEY, 'split');
  expect(initialView()).toBe('split');
  window.localStorage.setItem(VIEW_KEY, 'bogus');
  expect(initialView()).toBe('edit');
});

test('localStorage 不可用时 initialView 退回 edit', () => {
  const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('blocked');
    },
  });
  try {
    expect(initialView()).toBe('edit');
  } finally {
    if (original) Object.defineProperty(window, 'localStorage', original);
  }
});

test('状态与结论文案保持一致', () => {
  expect(STATUS_LABEL).toMatchObject({ draft: '草稿', published: '已发布', withdrawn: '已撤回' });
  expect(VERDICT_LABEL).toMatchObject({ supported: '支持', refuted: '证伪', open: '待验证' });
});
