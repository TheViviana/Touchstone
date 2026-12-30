import { expect, test, vi } from 'vitest';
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

function memoryHistory(initial: string | null = null) {
  let saved = initial;
  return {
    load: vi.fn(async () => saved),
    save: vi.fn(async (text: string) => {
      saved = text;
    }),
    read: () => saved,
  };
}

test('构造后从落盘快照恢复，流式消息收敛为已停止，损坏条目只丢那一条', async () => {
  const history = memoryHistory(
    JSON.stringify({
      sessions: [
        {
          id: 'chat-1',
          title: '旧对话',
          createdAt: 't1',
          updatedAt: 't2',
          groupId: 'group-1',
          messages: [
            { id: 'm1', role: 'assistant', text: '半截回答', status: 'streaming', at: 't' },
            { id: 'm2', role: 'user', text: '状态非法', status: 'bogus', at: 't' },
            { id: 'm3', role: 'bot', text: '角色非法', status: 'done', at: 't' },
            '不是对象',
          ],
        },
        { id: 'chat-2', title: '第二', createdAt: 't1', updatedAt: 't1' },
        { id: 'chat-3' },
      ],
      groups: [{ id: 'group-1', name: '运维', createdAt: 't1' }, { id: 'group-2' }],
      activeId: 'chat-1',
    }),
  );
  const store = createChatSessionStore({ clock, ids, history, debounceMs: 0 });

  await vi.waitFor(() => expect(store.getSnapshot().sessions).toHaveLength(2));
  const snapshot = store.getSnapshot();
  expect(snapshot.groups).toEqual([{ id: 'group-1', name: '运维', createdAt: 't1' }]);
  expect(snapshot.activeId).toBe('chat-1');
  expect(snapshot.sessions[0]).toMatchObject({ id: 'chat-1', groupId: 'group-1' });
  expect(snapshot.sessions[0]?.messages).toEqual([
    { id: 'm1', role: 'assistant', text: '半截回答', status: 'stopped', at: 't' },
  ]);
});

test('落盘回答结构校验：缺 citations 或引用损坏时弃用 answer 并保留文本', async () => {
  const history = memoryHistory(
    JSON.stringify({
      sessions: [
        {
          id: 'chat-1',
          title: '旧对话',
          createdAt: 't1',
          updatedAt: 't2',
          messages: [
            {
              id: 'ok',
              role: 'assistant',
              text: '有效回答',
              status: 'done',
              at: 't',
              answer: {
                question: '问题',
                answer: '有效回答',
                askedAt: 't',
                traceId: 'trace-1',
                citations: [
                  {
                    doc: 'doc-a',
                    noteId: 'note-1',
                    historical: false,
                    stale: true,
                    snippet: { start: 0, end: 4 },
                    text: '摘录',
                  },
                ],
              },
            },
            {
              id: 'bad-missing',
              role: 'assistant',
              text: '回归文本',
              status: 'done',
              at: 't',
              answer: { question: '问题', answer: '回答', askedAt: 't' },
            },
            {
              id: 'bad-citation',
              role: 'assistant',
              text: '回归文本二',
              status: 'done',
              at: 't',
              answer: {
                question: '问题',
                answer: '回答',
                askedAt: 't',
                citations: [{ doc: 42, noteId: null }],
              },
            },
          ],
        },
      ],
      activeId: 'chat-1',
    }),
  );
  const store = createChatSessionStore({ clock, ids, history, debounceMs: 0 });

  await vi.waitFor(() => expect(store.getSnapshot().sessions).toHaveLength(1));
  const messages = store.getSnapshot().sessions[0]?.messages ?? [];
  expect(messages[0]?.answer).toEqual({
    question: '问题',
    answer: '有效回答',
    askedAt: 't',
    traceId: 'trace-1',
    citations: [
      {
        doc: 'doc-a',
        noteId: 'note-1',
        historical: false,
        stale: true,
        snippet: { start: 0, end: 4 },
        text: '摘录',
      },
    ],
  });
  expect(messages[1]?.answer).toBeUndefined();
  expect(messages[1]?.text).toBe('回归文本');
  expect(messages[2]?.answer).toBeUndefined();
  expect(messages[2]?.text).toBe('回归文本二');
});

test('当前选中丢失时回落到最后一条会话；坏 JSON 与读盘失败都保持空', async () => {
  const fallback = createChatSessionStore({
    clock,
    ids,
    history: memoryHistory(
      JSON.stringify({
        sessions: [{ id: 'chat-1', title: '一', createdAt: 't', updatedAt: 't' }],
        activeId: 'missing',
      }),
    ),
    debounceMs: 0,
  });
  await vi.waitFor(() => expect(fallback.getSnapshot().sessions).toHaveLength(1));
  expect(fallback.getSnapshot().activeId).toBe('chat-1');

  const broken = createChatSessionStore({
    clock,
    ids,
    history: memoryHistory('{oops'),
    debounceMs: 0,
  });
  const failing = createChatSessionStore({
    clock,
    ids,
    history: {
      load: async () => {
        throw new Error('读取失败');
      },
      save: async () => undefined,
    },
    debounceMs: 0,
  });
  await Promise.resolve();
  expect(broken.getSnapshot()).toEqual({ sessions: [], groups: [], activeId: null });
  expect(failing.getSnapshot()).toEqual({ sessions: [], groups: [], activeId: null });
});

test('构造后已经开了新会话时，恢复不覆盖本地内容', async () => {
  const history = memoryHistory(
    JSON.stringify({
      sessions: [{ id: 'chat-old', title: '旧', createdAt: 't', updatedAt: 't' }],
      activeId: 'chat-old',
    }),
  );
  const store = createChatSessionStore({ clock, ids, history, debounceMs: 0 });
  const local = store.create('新的');
  await vi.waitFor(() => expect(history.load).toHaveBeenCalled());
  await store.flush();
  expect(store.getSnapshot().sessions.map((session) => session.id)).toEqual([local]);
});

test('变更去抖落盘，flush 立即写盘且没有新改动时不重复写', async () => {
  const history = memoryHistory();
  const store = createChatSessionStore({ clock, ids, history, debounceMs: 0 });
  const sessionId = store.create('问答');
  store.append(sessionId, {
    id: 'm1',
    role: 'user',
    text: '备份怎么做',
    status: 'done',
    at: clock.now(),
  });

  await store.flush();
  const saved = JSON.parse(history.read() ?? '{}') as { sessions?: Array<{ id: string }> };
  expect(saved.sessions?.[0]?.id).toBe(sessionId);
  const writes = history.save.mock.calls.length;
  await store.flush();
  expect(history.save.mock.calls.length).toBe(writes);
});

test('写盘失败不抛错；没有注入历史端口时 flush 是空操作', async () => {
  const store = createChatSessionStore({
    clock,
    ids,
    history: {
      load: async () => null,
      save: async () => {
        throw new Error('磁盘只读');
      },
    },
    debounceMs: 0,
  });
  store.create('问答');
  await expect(store.flush()).resolves.toBeUndefined();

  const memoryOnly = createChatSessionStore({ clock, ids });
  memoryOnly.create('问答');
  await expect(memoryOnly.flush()).resolves.toBeUndefined();
});

test('写盘失败不把改动标记为已保存，下一次 flush 重试成功', async () => {
  let attempts = 0;
  let saved: string | null = null;
  const store = createChatSessionStore({
    clock,
    ids,
    history: {
      load: async () => null,
      save: async (text) => {
        attempts += 1;
        if (attempts === 1) throw new Error('磁盘只读');
        saved = text;
      },
    },
    debounceMs: 0,
  });
  const sessionId = store.create('问答');

  // 第一次写盘失败：随后关窗前那次 flush 必须还能补写，而不是当成已落盘。
  await store.flush();
  expect(saved).toBeNull();

  await store.flush();
  expect(attempts).toBe(2);
  expect(
    (JSON.parse(saved ?? '{}') as { sessions?: Array<{ id: string }> }).sessions?.[0]?.id,
  ).toBe(sessionId);

  // 重试成功后不再重复写盘。
  await store.flush();
  expect(attempts).toBe(2);
});

test('写盘失败后按退避自动重试，最多 3 次后停止且仍可 flush 补写', async () => {
  let attempts = 0;
  let saved: string | null = null;
  const store = createChatSessionStore({
    clock,
    ids,
    history: {
      load: async () => null,
      save: async (text) => {
        attempts += 1;
        if (attempts <= 2) throw new Error('暂时失败');
        saved = text;
      },
    },
    debounceMs: 0,
    retryMs: 5,
  });
  const sessionId = store.create('问答');
  await vi.waitFor(() => expect(saved).not.toBeNull());
  expect(attempts).toBe(3);
  const parsed = JSON.parse(saved ?? '{}') as { sessions?: Array<{ id: string }> };
  expect(parsed.sessions?.[0]?.id).toBe(sessionId);

  // 持续失败时重试次数有上限，之后由下一次变更或 flush 触发再写。
  let failing = 0;
  const stuck = createChatSessionStore({
    clock,
    ids,
    history: {
      load: async () => null,
      save: async () => {
        failing += 1;
        throw new Error('一直失败');
      },
    },
    debounceMs: 0,
    retryMs: 2,
  });
  stuck.create('卡住');
  await vi.waitFor(() => expect(failing).toBe(4));
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(failing).toBe(4);
  await stuck.flush();
  expect(failing).toBe(5);
});

test('恢复会话时保留内联合法技能快照，并丢弃损坏的技能条目', async () => {
  const history = memoryHistory(
    JSON.stringify({
      sessions: [
        {
          id: 'chat-skill',
          title: '技能对话',
          createdAt: 't1',
          updatedAt: 't2',
          messages: [
            {
              id: 'u1',
              role: 'user',
              text: '整理内容',
              status: 'done',
              at: 't',
              skills: [
                { id: 'builtin-skill-outline', name: '结构提纲' },
                { id: 7, name: '坏技能' },
                '坏项',
              ],
            },
            { id: 'a1', role: 'assistant', text: '整理结果', status: 'done', at: 't', skills: [] },
          ],
        },
      ],
      activeId: 'chat-skill',
    }),
  );
  const store = createChatSessionStore({ clock, ids, history, debounceMs: 0 });
  await vi.waitFor(() => expect(store.getSnapshot().sessions).toHaveLength(1));
  const messages = store.getSnapshot().sessions[0]?.messages ?? [];
  expect(messages[0]?.skills).toEqual([{ id: 'builtin-skill-outline', name: '结构提纲' }]);
  expect(messages[1]?.skills).toBeUndefined();
});

test('新建会话默认标题随语言生成，自定义标题与已持久化标题不被改写', async () => {
  const store = createChatSessionStore({ clock, ids });
  const zh = store.create();
  const en = store.create(undefined, { locale: 'en' });
  const custom = store.create('自定义标题', { locale: 'en' });

  const sessions = store.getSnapshot().sessions;
  expect(sessions.find((session) => session.id === zh)?.title).toBe('新对话');
  expect(sessions.find((session) => session.id === en)?.title).toBe('New chat');
  expect(sessions.find((session) => session.id === custom)?.title).toBe('自定义标题');

  const history = memoryHistory(
    JSON.stringify({
      sessions: [{ id: 'chat-saved', title: '新对话', createdAt: 't', updatedAt: 't' }],
      activeId: 'chat-saved',
    }),
  );
  const restored = createChatSessionStore({ clock, ids, history, debounceMs: 0 });
  await vi.waitFor(() => expect(restored.getSnapshot().sessions).toHaveLength(1));
  expect(restored.getSnapshot().sessions[0]?.title).toBe('新对话');
});
