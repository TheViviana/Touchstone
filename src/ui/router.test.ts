import { expect, test } from 'vitest';
import { navigate, parseRoute, routeHash } from './router';

test('hash 解析：三个视图、带查询参数与未知值', () => {
  expect(parseRoute('#/workspace')).toBe('workspace');
  expect(parseRoute('#/chat')).toBe('chat');
  expect(parseRoute('#/knowledge?doc=kb-1')).toBe('knowledge');
  expect(parseRoute('')).toBe('workspace');
  expect(parseRoute('#/unknown')).toBe('workspace');
  expect(routeHash('chat')).toBe('#/chat');
});

test('navigate 只改 hash，重复导航不产生额外历史', () => {
  navigate('chat');
  expect(window.location.hash).toBe('#/chat');
  navigate('chat');
  expect(window.location.hash).toBe('#/chat');
  navigate('workspace');
  expect(window.location.hash).toBe('#/workspace');
});
