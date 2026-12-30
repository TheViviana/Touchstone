import { afterEach, expect, test } from 'vitest';
import {
  STATUS_LABEL,
  VERDICT_LABEL,
  VIEW_KEY,
  initialView,
  statusLabel,
  verdictLabel,
} from './workspace-meta';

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

test('状态与结论 helper 支持三语，未知值回落原值', () => {
  expect(statusLabel('draft', 'zh-Hans')).toBe('草稿');
  expect(statusLabel('draft', 'zh-Hant')).toBe('草稿');
  expect(statusLabel('draft', 'en')).toBe('Draft');
  expect(statusLabel('published', 'zh-Hant')).toBe('已發布');
  expect(statusLabel('published', 'en')).toBe('Published');
  expect(statusLabel('unknown', 'en')).toBe('unknown');

  expect(verdictLabel('supported', 'en')).toBe('Supported');
  expect(verdictLabel('refuted', 'zh-Hant')).toBe('證偽');
  expect(verdictLabel('open', 'en')).toBe('To verify');
  expect(verdictLabel('unknown', 'zh-Hant')).toBe('unknown');
});
