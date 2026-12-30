import { afterEach, expect, test, vi } from 'vitest';
import { DEFAULT_GREETING, DEFAULT_PROFILE } from '@kernel';
import { createBrowserKeyValueStore } from '../adapters/browser/key-value';
import { createAssistantStores } from './assistant-stores';

// 单测与桌面同构：真实 localStorage 适配器 + 本用例独占的一套实例。
const { promptLibrary, skillLibrary, memoryStore, profileStore } = createAssistantStores(
  createBrowserKeyValueStore(),
);

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

test('提示词库：两套界面默认提示词、增改删、导入与订阅', () => {
  const listener = vi.fn();
  const off = promptLibrary.subscribe(listener);
  expect(promptLibrary.get('editor').length).toBe(2);
  expect(promptLibrary.get('chat').length).toBe(2);

  expect(() => promptLibrary.save('editor', { name: '  ', content: 'x' })).toThrow(
    'Prompt name and content cannot be empty',
  );
  const saved = promptLibrary.save('editor', {
    name: '  我的提示词 ',
    description: ' 说明 ',
    content: ' 只输出正文 ',
  });
  expect(saved).toMatchObject({
    scope: 'editor',
    name: '我的提示词',
    description: '说明',
    source: 'manual',
  });
  expect(promptLibrary.get('editor')[0]?.id).toBe(saved.id);

  const updated = promptLibrary.save('editor', {
    id: saved.id,
    name: '改名',
    content: '新内容',
  });
  expect(updated).toMatchObject({
    id: saved.id,
    name: '改名',
    content: '新内容',
    createdAt: saved.createdAt,
  });

  const imported = promptLibrary.importMarkdown('chat', '规范.md', '# 引用规范\n保留编号');
  expect(imported).toMatchObject({ scope: 'chat', name: '引用规范', source: 'import' });
  expect(promptLibrary.get('chat')[0]?.id).toBe(imported.id);

  promptLibrary.remove('chat', imported.id);
  expect(promptLibrary.get('chat').some((item) => item.id === imported.id)).toBe(false);
  expect(listener).toHaveBeenCalled();
  off();
});

test('回忆库：自动替换、收集去重、删除与上下文截断', () => {
  const listener = vi.fn();
  const off = memoryStore.subscribe(listener);
  memoryStore.setAuto('editor', '   ');
  expect(memoryStore.get('editor')).toEqual([]);
  memoryStore.setAuto('editor', '当前笔记摘要');
  const first = memoryStore.get('editor')[0];
  expect(first).toMatchObject({ source: 'auto', text: '当前笔记摘要' });
  const calls = listener.mock.calls.length;
  memoryStore.setAuto('editor', '当前笔记摘要');
  expect(listener.mock.calls.length).toBe(calls);

  memoryStore.setAuto('editor', '更新后的摘要');
  expect(memoryStore.get('editor').filter((item) => item.source === 'auto')).toHaveLength(1);
  expect(memoryStore.get('editor')[0]?.id).toBe(first?.id);

  expect(memoryStore.collect('chat', '  ')).toBeNull();
  const collected = memoryStore.collect('chat', '我偏好先结论后证据');
  expect(collected).toMatchObject({ scope: 'chat', source: 'collected' });
  expect(memoryStore.collect('chat', '我偏好先结论后证据')?.id).toBe(collected?.id);

  for (let index = 0; index < 14; index += 1) memoryStore.collect('editor', `收集 ${index}`);
  expect(memoryStore.get('editor').length).toBe(12);
  expect(memoryStore.context('chat')).toContain('我偏好先结论后证据');
  memoryStore.remove('chat', collected!.id);
  expect(memoryStore.context('chat')).toBe('');
  expect(memoryStore.get('editor').length).toBe(12);
  off();
});

test('技能库：内置只读技能 + 新增、修改、导入与删除', () => {
  const builtin = skillLibrary.list().find((item) => item.source === 'builtin');
  expect(builtin).toMatchObject({
    id: 'builtin-skill-brainstorming',
    name: '头脑风暴',
    allowGeneral: true,
  });
  expect(builtin?.content).toContain('# Brainstorming');
  expect(skillLibrary.list()).toHaveLength(7);
  expect(skillLibrary.list().every((item) => item.source === 'builtin' && item.allowGeneral)).toBe(
    true,
  );
  expect(skillLibrary.list().map((item) => item.name)).toEqual([
    '头脑风暴',
    '摘要提炼',
    '结构提纲',
    '改写润色',
    '深度讲解',
    '审校核对',
    '行动清单',
  ]);
  // 列表引用在存储未变时保持稳定（useSyncExternalStore 要求）。
  expect(skillLibrary.list()).toBe(skillLibrary.list());
  expect(() =>
    skillLibrary.save({ id: 'builtin-skill-brainstorming', name: '改', content: '改' }),
  ).toThrow('Built-in skills cannot be modified');
  expect(() => skillLibrary.remove('builtin-skill-brainstorming')).toThrow(
    'Built-in skills cannot be deleted',
  );

  expect(() => skillLibrary.save({ name: '', content: 'x' })).toThrow(
    'Skill name and content cannot be empty',
  );
  const saved = skillLibrary.save({
    name: ' 引用规范 ',
    description: ' 说明 ',
    content: ' 按编号引用 ',
  });
  expect(saved).toMatchObject({
    name: '引用规范',
    description: '说明',
    source: 'manual',
    allowGeneral: false,
  });
  expect(skillLibrary.list()).toHaveLength(8);

  const updated = skillLibrary.save({ id: saved.id, name: '引用规范 v2', content: '更新' });
  expect(updated).toMatchObject({ id: saved.id, name: '引用规范 v2', content: '更新' });

  const imported = skillLibrary.importMarkdown('术语.md', '---\nname: 术语表\n---\n统一译名');
  expect(imported).toMatchObject({ name: '术语表', source: 'import' });
  expect(skillLibrary.list()).toHaveLength(9);

  skillLibrary.remove(saved.id);
  expect(
    skillLibrary
      .list()
      .filter((item) => item.source !== 'builtin')
      .map((item) => item.id),
  ).toEqual([imported.id]);
  expect(skillLibrary.list()).toHaveLength(8);
});

test('个人资料：保存、空名字回退与缺省问候语', () => {
  expect(profileStore.get()).toEqual(DEFAULT_PROFILE);
  const saved = profileStore.save({ name: '  TheViviana ', greeting: '  你好 {{name}}  ' });
  expect(saved).toEqual({ name: 'TheViviana', greeting: '你好 {{name}}' });
  expect(profileStore.get()).toEqual(saved);
  expect(profileStore.save({ name: '', greeting: '' })).toEqual({
    name: '',
    greeting: DEFAULT_GREETING,
  });
  expect(profileStore.save({ name: undefined, greeting: undefined })).toEqual(DEFAULT_PROFILE);
});

test('损坏存储、非法条目与不可用 localStorage 回退', () => {
  window.localStorage.setItem('touchstone.prompts.v1', '{bad');
  expect(promptLibrary.get('editor')).toHaveLength(2);
  window.localStorage.setItem(
    'touchstone.skills.v1',
    JSON.stringify({
      skills: [
        { name: '', content: 'x' },
        { name: 'A', content: 'ok' },
        // 与内置技能同 id 的旧条目读取时忽略，避免与只读内置项重复。
        { id: 'builtin-skill-brainstorming', name: '冒名', content: '重复' },
        { name: '显式通用', content: '允许通用', allowGeneral: true },
      ],
    }),
  );
  expect(skillLibrary.list()).toHaveLength(9);
  expect(skillLibrary.list().slice(0, 3)).toMatchObject([
    { name: 'A', allowGeneral: false },
    { name: '显式通用', allowGeneral: true },
    { id: 'builtin-skill-brainstorming', source: 'builtin', name: '头脑风暴' },
  ]);
  expect(skillLibrary.list()[3]).toMatchObject({
    id: 'builtin-skill-summarize',
    source: 'builtin',
    name: '摘要提炼',
  });
  window.localStorage.setItem(
    'touchstone.memories.v1',
    JSON.stringify({ editor: [{ text: '保留' }, { text: '' }] }),
  );
  expect(memoryStore.get('editor')).toMatchObject([{ text: '保留', source: 'collected' }]);
  window.localStorage.setItem('touchstone.profile.v1', '[]');
  expect(profileStore.get()).toEqual(DEFAULT_PROFILE);

  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
    removeItem: () => {
      throw new Error('blocked');
    },
  });
  expect(promptLibrary.get('editor')).toHaveLength(2);
  expect(() => promptLibrary.save('editor', { name: '离线', content: '仅本次会话' })).not.toThrow();
  expect(promptLibrary.get('editor')[0]?.name).toBe('离线');
});
