import { expect, test, vi } from 'vitest';
import {
  loadKnowledgeGroupState,
  loadKnowledgeView,
  saveKnowledgeGroupState,
  saveKnowledgeView,
} from './knowledge-prefs';

test('知识库视角默认主标签，可保存为全部标签；坏值回退默认', () => {
  window.localStorage.clear();
  expect(loadKnowledgeView()).toBe('primary');
  saveKnowledgeView('all');
  expect(window.localStorage.getItem('touchstone.knowledge.view')).toBe('all');
  expect(loadKnowledgeView()).toBe('all');
  window.localStorage.setItem('touchstone.knowledge.view', 'invalid');
  expect(loadKnowledgeView()).toBe('primary');
  const throwing = window.localStorage;
  const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('denied');
  });
  expect(loadKnowledgeView(throwing)).toBe('primary');
  get.mockRestore();
});

test('折叠状态保存为布尔映射，坏 JSON/非对象/非布尔值被过滤', () => {
  window.localStorage.clear();
  expect(loadKnowledgeGroupState()).toEqual({});
  saveKnowledgeGroupState({ 'primary:explicit:Git': false, 'all:directory:课程': true });
  expect(loadKnowledgeGroupState()).toEqual({
    'primary:explicit:Git': false,
    'all:directory:课程': true,
  });

  window.localStorage.setItem('touchstone.knowledge.groups.v1', 'bad json');
  expect(loadKnowledgeGroupState()).toEqual({});
  window.localStorage.setItem('touchstone.knowledge.groups.v1', '[]');
  expect(loadKnowledgeGroupState()).toEqual({});
  window.localStorage.setItem(
    'touchstone.knowledge.groups.v1',
    JSON.stringify({ keep: true, drop: 'yes', number: 1 }),
  );
  expect(loadKnowledgeGroupState()).toEqual({ keep: true });

  const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('denied');
  });
  expect(() => saveKnowledgeGroupState({ a: true })).not.toThrow();
  set.mockRestore();
});
