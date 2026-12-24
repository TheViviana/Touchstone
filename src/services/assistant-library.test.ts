import { afterEach, expect, test, vi } from 'vitest';
import {
  DEFAULT_GREETING,
  DEFAULT_PROFILE,
  chatMemoryText,
  editorMemoryText,
  formatGreeting,
  memoryStore,
  parseImportedMarkdown,
  profileStore,
  promptLibrary,
  skillLibrary,
} from './assistant-library';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

test('解析导入的 Markdown：frontmatter、标题与文件名回退', () => {
  const withFront = parseImportedMarkdown(
    '\uFEFF---\nname: "引用规范"\ndescription: 引用格式\n---\n\n正文第一行\n',
    'a.md',
  );
  expect(withFront).toEqual({ name: '引用规范', description: '引用格式', content: '正文第一行' });
  const withTitle = parseImportedMarkdown('# 校对清单\n\n逐条检查\n第二行', 'b.md');
  expect(withTitle).toEqual({
    name: '校对清单',
    description: '逐条检查',
    content: '# 校对清单\n\n逐条检查\n第二行',
  });
  expect(parseImportedMarkdown('只有正文', '我的提示词.md')).toEqual({
    name: '我的提示词',
    description: '只有正文',
    content: '只有正文',
  });
  expect(parseImportedMarkdown('   ', '')).toMatchObject({ name: '未命名', content: '' });
});

test('提示词库：两套界面默认提示词、增改删、导入与订阅', () => {
  const listener = vi.fn();
  const off = promptLibrary.subscribe(listener);
  expect(promptLibrary.get('editor').length).toBe(2);
  expect(promptLibrary.get('chat').length).toBe(2);

  expect(() => promptLibrary.save('editor', { name: '  ', content: 'x' })).toThrow(
    '提示词名称和内容不能为空',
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

test('技能库：新增、修改、导入与删除', () => {
  expect(() => skillLibrary.save({ name: '', content: 'x' })).toThrow('技能名称和内容不能为空');
  const saved = skillLibrary.save({
    name: ' 引用规范 ',
    description: ' 说明 ',
    content: ' 按编号引用 ',
  });
  expect(saved).toMatchObject({ name: '引用规范', description: '说明', source: 'manual' });
  expect(skillLibrary.list()).toHaveLength(1);

  const updated = skillLibrary.save({ id: saved.id, name: '引用规范 v2', content: '更新' });
  expect(updated).toMatchObject({ id: saved.id, name: '引用规范 v2', content: '更新' });

  const imported = skillLibrary.importMarkdown('术语.md', '---\nname: 术语表\n---\n统一译名');
  expect(imported).toMatchObject({ name: '术语表', source: 'import' });
  expect(skillLibrary.list()).toHaveLength(2);

  skillLibrary.remove(saved.id);
  expect(skillLibrary.list().map((item) => item.id)).toEqual([imported.id]);
});

test('个人资料与问候语：保存、默认占位符清理与空名字回退', () => {
  expect(profileStore.get()).toEqual(DEFAULT_PROFILE);
  expect(formatGreeting({ name: '', greeting: DEFAULT_GREETING })).toBe('你好，今天想整理什么？');
  expect(formatGreeting({ name: 'TheViviana', greeting: DEFAULT_GREETING })).toBe(
    '你好，TheViviana，今天想整理什么？',
  );
  expect(formatGreeting({ name: 'A', greeting: '  {{ name }} ，， 欢迎  ' })).toBe('A， 欢迎');
  expect(formatGreeting({ name: '', greeting: '，你好，' })).toBe('你好');
  expect(formatGreeting({ name: '', greeting: '   ' })).toBe('你好，今天想整理什么？');
  expect(formatGreeting({ name: '', greeting: '{{name}}' })).toBe(DEFAULT_GREETING);

  const saved = profileStore.save({ name: '  TheViviana ', greeting: '  你好 {{name}}  ' });
  expect(saved).toEqual({ name: 'TheViviana', greeting: '你好 {{name}}' });
  expect(profileStore.get()).toEqual(saved);
  expect(profileStore.save({ name: '', greeting: '' })).toEqual({
    name: '',
    greeting: DEFAULT_GREETING,
  });
  expect(profileStore.save({ name: undefined, greeting: undefined })).toEqual(DEFAULT_PROFILE);
});

test('自动回忆文本：笔记摘要与对话摘要', () => {
  const editorText = editorMemoryText({
    title: '世界人权宣言',
    body: '---\nid: x\n---\n# 序言\n\n第一条 人生而自由。\n\n## 第二条\n',
    tags: ['人权', '法律'],
  });
  expect(editorText).toContain('《世界人权宣言》');
  expect(editorText).toContain('章节：序言、第二条');
  expect(editorText).toContain('标签：#人权 #法律');
  expect(editorText).toContain('摘要：第一条 人生而自由。');
  const simple = editorMemoryText({ title: '', body: '普通正文', tags: [] });
  expect(simple).toContain('《未命名笔记》');
  expect(simple).not.toContain('章节');

  expect(chatMemoryText('新对话', [])).toBe('');
  expect(chatMemoryText('新对话', [{ role: 'user', text: '问题', status: 'done' }])).toBe(
    '《新对话》 · 最近提问：问题',
  );
  const chatText = chatMemoryText('问答', [
    { role: 'user', text: '问题一', status: 'done' },
    { role: 'assistant', text: '未完成', status: 'streaming' },
    { role: 'assistant', text: '最终回答', status: 'done' },
  ]);
  expect(chatText).toBe('《问答》 · 最近提问：问题一 · 最近回答：最终回答');
  expect(chatMemoryText('问答', [{ role: 'assistant', text: '已停止', status: 'stopped' }])).toBe(
    '《问答》 · 最近回答：已停止',
  );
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
      ],
    }),
  );
  expect(skillLibrary.list()).toMatchObject([{ name: 'A' }]);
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
