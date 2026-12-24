import { expect, test } from 'vitest';
import { createChatSessionStore } from './chat-sessions';

let tick = 0;
const clock = { now: () => `2026-12-23T09:00:0${(tick += 1)}.000Z` };
const ids = (() => {
  let next = 0;
  return { next: (prefix: string) => `${prefix}-${(next += 1)}` };
})();

test('新建会话自动选中，标题默认新对话', () => {
  const store = createChatSessionStore({ clock, ids });
  const id = store.create();

  expect(store.getSnapshot()).toMatchObject({ activeId: id });
  expect(store.getSnapshot().sessions[0]).toMatchObject({ id, title: '新对话', messages: [] });
});

test('追加消息与补丁都会更新会话时间且不共享引用', () => {
  const store = createChatSessionStore({ clock, ids });
  const id = store.create();
  const before = store.getSnapshot();

  store.append(id, {
    id: 'm1',
    role: 'user',
    text: '备份怎么做',
    status: 'done',
    at: clock.now(),
  });
  store.patch(id, 'm1', { status: 'done', text: '更新后的问题' });

  expect(store.getSnapshot()).not.toBe(before);
  expect(store.getSnapshot().sessions[0]?.messages[0]).toMatchObject({
    id: 'm1',
    text: '更新后的问题',
  });
});

test('切换与删除会话：删除当前会话后回落到最后一个', () => {
  const store = createChatSessionStore({ clock, ids });
  const first = store.create('第一个');
  const second = store.create('第二个');

  store.select(first);
  expect(store.getSnapshot().activeId).toBe(first);
  store.select('不存在');
  expect(store.getSnapshot().activeId).toBe(first);

  store.remove(first);
  expect(store.getSnapshot()).toMatchObject({
    activeId: second,
    sessions: [{ id: second }],
  });

  store.remove(second);
  expect(store.getSnapshot()).toEqual({ sessions: [], groups: [], activeId: null });
});

test('重复 patch 不存在的消息是空操作，不抛错', () => {
  const store = createChatSessionStore({ clock, ids });
  const id = store.create();
  store.patch(id, 'missing', { text: 'x' });
  expect(store.getSnapshot().sessions[0]?.messages).toEqual([]);
});

test('空标题不覆盖会话名', () => {
  const store = createChatSessionStore({ clock, ids });
  const id = store.create('保留标题');
  store.rename(id, '   ');
  expect(store.getSnapshot().sessions[0]?.title).toBe('保留标题');
});

test('自定义分组：新建、去重、移动会话、删除分组后会话回到未分组', () => {
  const store = createChatSessionStore({ clock, ids });
  const sessionId = store.create('备份问答');
  const groupId = store.createGroup('运维');
  expect(groupId).not.toBe('');
  expect(store.createGroup('  运维  ')).toBe(groupId);
  expect(store.createGroup('   ')).toBe('');
  expect(store.getSnapshot().groups.map((group) => group.name)).toEqual(['运维']);

  store.moveSession(sessionId, groupId);
  expect(store.getSnapshot().sessions[0]?.groupId).toBe(groupId);
  store.moveSession(sessionId, 'missing');
  expect(store.getSnapshot().sessions[0]?.groupId).toBe(groupId);

  store.renameGroup(groupId, '日常运维');
  expect(store.getSnapshot().groups[0]?.name).toBe('日常运维');
  store.renameGroup(groupId, '   ');
  expect(store.getSnapshot().groups[0]?.name).toBe('日常运维');

  store.removeGroup(groupId);
  expect(store.getSnapshot().groups).toEqual([]);
  expect(store.getSnapshot().sessions[0]?.groupId).toBeNull();
});

test('清空会话历史：移除全部会话、分组并清空当前选中', () => {
  const store = createChatSessionStore({ clock, ids });
  const sessionId = store.create('待清空');
  store.append(sessionId, {
    id: 'm1',
    role: 'user',
    text: '问题',
    status: 'done',
    at: clock.now(),
  });
  store.createGroup('分组');
  store.clear();
  expect(store.getSnapshot()).toEqual({ sessions: [], groups: [], activeId: null });
});
