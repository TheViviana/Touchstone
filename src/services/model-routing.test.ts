import { beforeEach, expect, test } from 'vitest';
import {
  createBrowserKeyValueStore,
  createMemoryKeyValueStore,
} from '../adapters/browser/key-value';
import * as localStore from './local-store';
import {
  applyRoutingFromConfig,
  effectiveModel,
  loadModelRouting,
  saveModelRouting,
} from './model-routing';

beforeEach(() => {
  globalThis.localStorage?.clear();
});

test('默认全部跟随默认模型；保存时按任务合并并去除空白', () => {
  expect(loadModelRouting()).toEqual({ chat: '', writing: '', translate: '' });
  expect(saveModelRouting({ chat: '  chat-a  ', writing: 'write-b' })).toEqual({
    chat: 'chat-a',
    writing: 'write-b',
    translate: '',
  });
  expect(saveModelRouting({ translate: 'trans-c' })).toEqual({
    chat: 'chat-a',
    writing: 'write-b',
    translate: 'trans-c',
  });
});

test('effectiveModel 路由优先，未配置时回退默认模型（去空白）', () => {
  saveModelRouting({ chat: 'chat-a', writing: '', translate: 'trans-c' });
  expect(effectiveModel('chat', 'fallback')).toBe('chat-a');
  expect(effectiveModel('writing', '  fallback  ')).toBe('fallback');
  expect(effectiveModel('translate', 'fallback')).toBe('trans-c');
  expect(effectiveModel('writing', '')).toBe('');
});

test('applyRoutingFromConfig 用配置覆盖三项（缺省为空）', () => {
  saveModelRouting({ chat: 'old', writing: 'old-w', translate: 'old-t' });
  expect(applyRoutingFromConfig({ routeChatModel: 'c', routeTranslateModel: 't' })).toEqual({
    chat: 'c',
    writing: '',
    translate: 't',
  });
  expect(loadModelRouting().chat).toBe('c');
});

test('存储后端可注入：配置内存后端后不再读写 localStorage', () => {
  const { configureLocalStoreBackend } = localStore;
  configureLocalStoreBackend(createMemoryKeyValueStore());
  try {
    globalThis.localStorage.setItem(
      'touchstone.model.routing',
      JSON.stringify({ chat: 'from-localstorage' }),
    );
    expect(loadModelRouting().chat).toBe('');

    saveModelRouting({ writing: 'w-model' });

    expect(loadModelRouting().writing).toBe('w-model');
    expect(JSON.parse(globalThis.localStorage.getItem('touchstone.model.routing') ?? '{}')).toEqual(
      {
        chat: 'from-localstorage',
      },
    );
  } finally {
    configureLocalStoreBackend(createBrowserKeyValueStore());
  }
});

test('localStorage 损坏或不可写时安全回退', () => {
  globalThis.localStorage.setItem('touchstone.model.routing', '{broken');
  expect(loadModelRouting()).toEqual({ chat: '', writing: '', translate: '' });
  globalThis.localStorage.setItem('touchstone.model.routing', 'null');
  expect(loadModelRouting()).toEqual({ chat: '', writing: '', translate: '' });
  globalThis.localStorage.setItem(
    'touchstone.model.routing',
    JSON.stringify({ chat: 1, writing: '  w ', translate: null }),
  );
  expect(loadModelRouting()).toEqual({ chat: '', writing: 'w', translate: '' });
  const original = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = () => {
    throw new Error('quota');
  };
  try {
    expect(() => saveModelRouting({ chat: 'x' })).not.toThrow();
  } finally {
    globalThis.localStorage.setItem = original;
  }
});
