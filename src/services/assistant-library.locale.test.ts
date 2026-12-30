import { createMemoryKeyValueStore } from '@adapters';
import type { Locale } from '@kernel';
import { expect, test } from 'vitest';
import { createPromptLibrary, createSkillLibrary, defaultPrompts } from './assistant-library';
import { createProfileStore } from './assistant-profile';
import { createAssistantStores } from './assistant-stores';

test('技能库：内置技能按 locale 派生名称/描述/正文，用户技能原样且顺序不变', () => {
  const skillLibrary = createSkillLibrary(createMemoryKeyValueStore());
  const zh = skillLibrary.list('zh-Hans');
  const en = skillLibrary.list('en');
  const hant = skillLibrary.list('zh-Hant');

  expect(zh.map((item) => item.name)).toEqual([
    '头脑风暴',
    '摘要提炼',
    '结构提纲',
    '改写润色',
    '深度讲解',
    '审校核对',
    '行动清单',
  ]);
  expect(en.map((item) => item.name)).toEqual([
    'Brainstorming',
    'Summarize',
    'Outline',
    'Rewrite & Polish',
    'Explain in Depth',
    'Review & Proofread',
    'Action Items',
  ]);
  expect(hant.map((item) => item.name)).toEqual([
    '腦力激盪',
    '摘要提煉',
    '結構提綱',
    '改寫潤色',
    '深度講解',
    '審校核對',
    '行動清單',
  ]);
  expect(en.find((item) => item.id === 'builtin-skill-summarize')).toMatchObject({
    source: 'builtin',
    allowGeneral: true,
    description:
      'Compress long documents, notes, meeting records, or conversations into an accurate, verifiable checklist of key points that can be used directly.',
  });
  expect(en.find((item) => item.id === 'builtin-skill-summarize')?.content).toContain(
    '# Key Point Summary',
  );
  expect(zh.find((item) => item.id === 'builtin-skill-summarize')?.content).toContain('# 要点提炼');
  // 同 locale 引用稳定，跨 locale 返回各自缓存。
  expect(skillLibrary.list('en')).toBe(en);
  expect(skillLibrary.list('zh-Hans')).toBe(zh);
  expect(en).not.toBe(zh);

  const custom = skillLibrary.save({
    name: '引用规范',
    description: '统一引用格式',
    content: '每个结论后标引用编号',
  });
  const enWithCustom = skillLibrary.list('en');
  expect(enWithCustom[0]).toEqual(custom);
  expect(enWithCustom[0]?.name).toBe('引用规范');
  expect(enWithCustom[0]?.content).toBe('每个结论后标引用编号');
  expect(enWithCustom).toHaveLength(8);
  expect(enWithCustom[7]).toMatchObject({ id: 'builtin-skill-actions', name: 'Action Items' });
  expect(() =>
    skillLibrary.save({ id: 'builtin-skill-brainstorming', name: '改', content: '改' }),
  ).toThrow('Built-in skills cannot be modified');
  expect(() => skillLibrary.remove('builtin-skill-brainstorming')).toThrow(
    'Built-in skills cannot be deleted',
  );
});

test('默认提示词种子按 locale 生成，且首次落盘沿用创建时 locale', () => {
  const zh = defaultPrompts();
  expect(zh.editor.map((item) => ({ id: item.id, name: item.name }))).toEqual([
    { id: 'builtin-editor-polish', name: '校对润色' },
    { id: 'builtin-editor-condense', name: '精简改写' },
  ]);
  expect(zh.chat.map((item) => item.name)).toEqual(['严谨引用', '要点归纳']);
  expect(zh.editor[0]).toMatchObject({
    scope: 'editor',
    description: '修正错别字与语病',
    content: '修正错别字、标点与语病，保持原意、术语和 Markdown 结构，只输出润色后的完整正文。',
    source: 'manual',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  });
  expect(zh.chat[0]?.content).toBe(
    '严格依据参考资料回答，每个关键结论标注引用编号，资料不足时明确说明未提及。',
  );

  const en = defaultPrompts('en');
  expect(en.editor[0]).toMatchObject({
    id: 'builtin-editor-polish',
    scope: 'editor',
    name: 'Proofread & Polish',
    description: 'Fix typos and grammar',
  });
  expect(en.editor[1]?.name).toBe('Concise Rewrite');
  expect(en.chat.map((item) => item.name)).toEqual(['Strict Citation', 'Key Points']);

  const hant = defaultPrompts('zh-Hant');
  expect(hant.editor.map((item) => item.name)).toEqual(['校對潤色', '精簡改寫']);
  expect(hant.chat.map((item) => item.name)).toEqual(['嚴謹引用', '要點歸納']);

  const backend = createMemoryKeyValueStore();
  const library = createPromptLibrary(backend, () => 'en');
  library.save('editor', { name: '自定义', content: '只输出正文' });
  const stored = JSON.parse(backend.get('touchstone.prompts.v1') ?? '{}') as {
    editor: Array<{ id: string; name: string; content: string }>;
  };
  expect(stored.editor.find((item) => item.id === 'builtin-editor-polish')).toMatchObject({
    name: 'Proofread & Polish',
  });
});

test('提示词库：未编辑的内置种子随 locale，编辑后固定为用户内容', () => {
  const backend = createMemoryKeyValueStore();
  const at = '2026-02-03T04:05:06.000Z';
  backend.set(
    'touchstone.prompts.v1',
    JSON.stringify({
      editor: [
        {
          id: 'builtin-editor-polish',
          name: '校对润色',
          description: '修正错别字与语病',
          content:
            '修正错别字、标点与语病，保持原意、术语和 Markdown 结构，只输出润色后的完整正文。',
          source: 'manual',
          createdAt: at,
          updatedAt: at,
        },
      ],
      chat: [],
    }),
  );
  const library = createPromptLibrary(backend);

  expect(library.get('editor', 'zh-Hans')[0]).toMatchObject({
    name: '校对润色',
    description: '修正错别字与语病',
    createdAt: at,
    updatedAt: at,
  });
  const en = library.get('editor', 'en')[0]!;
  expect(en).toMatchObject({
    id: 'builtin-editor-polish',
    scope: 'editor',
    name: 'Proofread & Polish',
    description: 'Fix typos and grammar',
    source: 'manual',
    createdAt: at,
    updatedAt: at,
  });
  expect(en.content).toContain('Fix typos, punctuation, and grammatical errors');
  expect(library.get('editor', 'zh-Hant')[0]).toMatchObject({ name: '校對潤色' });
  expect(library.get('editor', 'en')).toBe(library.get('editor', 'en'));
  expect(library.get('editor', 'en')).not.toBe(library.get('editor', 'zh-Hans'));

  const edited = library.save('editor', {
    id: 'builtin-editor-polish',
    name: '我的润色',
    content: '只改错别字',
  });
  expect(edited).toMatchObject({ name: '我的润色', content: '只改错别字' });
  expect(library.get('editor', 'en')[0]).toMatchObject({
    id: 'builtin-editor-polish',
    name: '我的润色',
    content: '只改错别字',
  });
  expect(library.get('editor', 'zh-Hans')[0]?.name).toBe('我的润色');

  const custom = library.save('chat', {
    name: '我的问答约束',
    description: '自定义说明',
    content: '先给结论',
  });
  expect(library.get('chat', 'en')[0]).toEqual(custom);
});

test('提示词库：首次创建按当前 locale 种子，未改动种子未落盘也能按 locale 读取', () => {
  let current: Locale = 'en';
  const backend = createMemoryKeyValueStore();
  const library = createPromptLibrary(backend, () => current);
  expect(library.get('editor')).toHaveLength(2);
  expect(library.get('editor', 'en').map((item) => item.name)).toEqual([
    'Proofread & Polish',
    'Concise Rewrite',
  ]);
  current = 'zh-Hant';
  expect(library.get('editor', 'zh-Hant').map((item) => item.name)).toEqual([
    '校對潤色',
    '精簡改寫',
  ]);
  expect(library.get('chat', 'en').map((item) => item.name)).toEqual([
    'Strict Citation',
    'Key Points',
  ]);
});

test('个人资料：注入 locale 后空问候保持空，自定义问候不改写不翻译', () => {
  const backend = createMemoryKeyValueStore();
  const profileStore = createProfileStore(backend, () => 'en');
  expect(profileStore.get()).toEqual({ name: '', greeting: '' });
  const empty = profileStore.save({ name: ' Ada ', greeting: '' });
  expect(empty).toEqual({ name: 'Ada', greeting: '' });
  expect(profileStore.get()).toEqual({ name: 'Ada', greeting: '' });
  expect(JSON.parse(backend.get('touchstone.profile.v1') ?? '{}')).toEqual({
    name: 'Ada',
    greeting: '',
  });

  const custom = profileStore.save({ name: 'Ada', greeting: '你好，{{name}}，欢迎回来' });
  expect(custom).toEqual({ name: 'Ada', greeting: '你好，{{name}}，欢迎回来' });
  expect(profileStore.get()).toEqual(custom);
});

test('助手容器把 locale 来源传给提示词库与个人资料库', () => {
  let current: Locale = 'en';
  const backend = createMemoryKeyValueStore();
  const stores = createAssistantStores(backend, { locale: () => current });
  expect(stores.profileStore.save({ name: 'Ada', greeting: '' })).toEqual({
    name: 'Ada',
    greeting: '',
  });
  expect(stores.promptLibrary.get('editor', current)[0]?.name).toBe('Proofread & Polish');
  current = 'zh-Hans';
  expect(stores.promptLibrary.get('editor', current)[0]?.name).toBe('校对润色');
});
