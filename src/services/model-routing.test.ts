import { beforeEach, expect, test, vi } from 'vitest';
import {
  createBrowserKeyValueStore,
  createMemoryKeyValueStore,
} from '../adapters/browser/key-value';
import { createModelRouting } from './model-routing';

const routing = createModelRouting(createBrowserKeyValueStore());

beforeEach(() => {
  globalThis.localStorage?.clear();
});

test('默认全部跟随默认模型；保存时按任务合并并去除空白', () => {
  expect(routing.load()).toEqual({ chat: '', writing: '', translate: '' });
  expect(routing.save({ chat: '  chat-a  ', writing: 'write-b' })).toEqual({
    chat: 'chat-a',
    writing: 'write-b',
    translate: '',
  });
  expect(routing.save({ translate: 'trans-c' })).toEqual({
    chat: 'chat-a',
    writing: 'write-b',
    translate: 'trans-c',
  });
});

test('effective 路由优先，未配置时回退默认模型（去空白）', () => {
  routing.save({ chat: 'chat-a', writing: '', translate: 'trans-c' });
  expect(routing.effective('chat', 'fallback')).toBe('chat-a');
  expect(routing.effective('writing', '  fallback  ')).toBe('fallback');
  expect(routing.effective('translate', 'fallback')).toBe('trans-c');
  expect(routing.effective('writing', '')).toBe('');
});

test('applyFromConfig 用配置覆盖三项（缺省为空）', () => {
  routing.save({ chat: 'old', writing: 'old-w', translate: 'old-t' });
  expect(routing.applyFromConfig({ routeChatModel: 'c', routeTranslateModel: 't' })).toEqual({
    chat: 'c',
    writing: '',
    translate: 't',
  });
  expect(routing.load().chat).toBe('c');
});

test('存储后端按实例注入：另一套实例用内存后端时互不覆盖', () => {
  const memory = createModelRouting(createMemoryKeyValueStore());
  globalThis.localStorage.setItem(
    'touchstone.model.routing',
    JSON.stringify({ chat: 'from-localstorage' }),
  );
  expect(memory.load().chat).toBe('');

  memory.save({ writing: 'w-model' });

  expect(memory.load().writing).toBe('w-model');
  expect(JSON.parse(globalThis.localStorage.getItem('touchstone.model.routing') ?? '{}')).toEqual({
    chat: 'from-localstorage',
  });
});

test('localStorage 损坏或不可写时安全回退', () => {
  globalThis.localStorage.setItem('touchstone.model.routing', '{broken');
  expect(routing.load()).toEqual({ chat: '', writing: '', translate: '' });
  globalThis.localStorage.setItem('touchstone.model.routing', 'null');
  expect(routing.load()).toEqual({ chat: '', writing: '', translate: '' });
  globalThis.localStorage.setItem(
    'touchstone.model.routing',
    JSON.stringify({ chat: 1, writing: '  w ', translate: null }),
  );
  expect(routing.load()).toEqual({ chat: '', writing: 'w', translate: '' });
  const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });
  try {
    expect(() => routing.save({ chat: 'x' })).not.toThrow();
    // 写盘失败时保持内存态：本次会话里路由仍然生效（保留上一次合并到的 writing）。
    expect(routing.load()).toEqual({ chat: 'x', writing: 'w', translate: '' });
    expect(routing.effective('chat', 'fallback')).toBe('x');
  } finally {
    setSpy.mockRestore();
  }
  // 存储恢复后可继续写盘，并结束内存兜底。
  routing.save({ chat: '', writing: '' });
  expect(routing.load()).toEqual({ chat: '', writing: '', translate: '' });
});
