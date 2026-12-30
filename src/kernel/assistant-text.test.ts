import { expect, test } from 'vitest';
import {
  DEFAULT_GREETING,
  chatMemoryText,
  defaultGreeting,
  editorMemoryText,
  formatGreeting,
  parseImportedMarkdown,
} from './assistant-text';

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
  expect(parseImportedMarkdown('---\ntitle: 标题优先\n---\n正文', 'c.md')).toMatchObject({
    name: '标题优先',
    description: '正文',
  });
});

test('问候语渲染：占位符替换、空白与标点收敛、空模板回退', () => {
  expect(formatGreeting({ name: '', greeting: DEFAULT_GREETING })).toBe('你好，今天想整理什么？');
  expect(formatGreeting({ name: 'TheViviana', greeting: DEFAULT_GREETING })).toBe(
    '你好，TheViviana，今天想整理什么？',
  );
  expect(formatGreeting({ name: 'A', greeting: '  {{ name }} ，， 欢迎  ' })).toBe('A， 欢迎');
  expect(formatGreeting({ name: '', greeting: '，你好，' })).toBe('你好');
  expect(formatGreeting({ name: '', greeting: '   ' })).toBe('你好，今天想整理什么？');
  expect(formatGreeting({ name: '', greeting: '{{name}}' })).toBe(DEFAULT_GREETING);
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

test('默认问候语三语模板与空名字渲染', () => {
  expect(defaultGreeting()).toBe(DEFAULT_GREETING);
  expect(defaultGreeting('zh-Hans')).toBe('你好，{{name}}，今天想整理什么？');
  expect(defaultGreeting('zh-Hant')).toBe('你好，{{name}}，今天想整理什麼？');
  expect(defaultGreeting('en')).toBe('Hello, {{name}}, what would you like to organize today?');

  expect(formatGreeting({ name: '', greeting: '' }, 'zh-Hans')).toBe('你好，今天想整理什么？');
  expect(formatGreeting({ name: '', greeting: '' }, 'zh-Hant')).toBe('你好，今天想整理什麼？');
  expect(formatGreeting({ name: '', greeting: '' }, 'en')).toBe(
    'Hello, what would you like to organize today?',
  );
  expect(formatGreeting({ name: 'Ada', greeting: '' }, 'en')).toBe(
    'Hello, Ada, what would you like to organize today?',
  );
  expect(formatGreeting({ name: '  ', greeting: '   ' }, 'en')).toBe(
    'Hello, what would you like to organize today?',
  );
  // 已保存的自定义问候语不随界面语言改写。
  expect(formatGreeting({ name: 'Ada', greeting: 'Hi {{name}}!' }, 'en')).toBe('Hi Ada!');
});

test('导入 Markdown 的未命名回退按语言输出', () => {
  expect(parseImportedMarkdown('   ', '').name).toBe('未命名');
  expect(parseImportedMarkdown('   ', '', 'zh-Hant').name).toBe('未命名');
  expect(parseImportedMarkdown('   ', '', 'en').name).toBe('Untitled');
});

test('自动回忆文本的三语标签', () => {
  const body = '# 序言\n\n第一条 人生而自由。\n\n## 第二条';
  const input = {
    title: '世界人权宣言',
    body: '---\nid: x\n---\n# 序言\n\n第一条 人生而自由。\n\n## 第二条\n',
    tags: ['人权', '法律'],
  };
  expect(editorMemoryText(input, 'zh-Hant')).toBe(
    `《世界人权宣言》 · ${body.length} 字 · 章節：序言、第二条 · 標籤：#人权 #法律 · 摘要：第一条 人生而自由。`,
  );
  expect(editorMemoryText(input, 'en')).toBe(
    `"世界人权宣言" · ${body.length} characters · Sections: 序言, 第二条 · Tags: #人权 #法律 · Summary: 第一条 人生而自由。`,
  );
  expect(editorMemoryText(input, 'zh-Hans')).toBe(
    `《世界人权宣言》 · ${body.length} 字 · 章节：序言、第二条 · 标签：#人权 #法律 · 摘要：第一条 人生而自由。`,
  );
  expect(editorMemoryText({ title: '', body: 'ordinary text', tags: [] }, 'en')).toBe(
    `"Untitled note" · ${'ordinary text'.length} characters · Summary: ordinary text`,
  );
  expect(editorMemoryText({ title: '', body: '普通正文', tags: [] }, 'zh-Hant')).toBe(
    `《未命名筆記》 · 4 字 · 摘要：普通正文`,
  );
  expect(editorMemoryText({ title: 't', body: 'x', tags: [] }, 'en')).toBe(
    '"t" · 1 character · Summary: x',
  );

  expect(
    chatMemoryText(
      '',
      [
        { role: 'user', text: 'Question', status: 'done' },
        { role: 'assistant', text: 'Answer', status: 'done' },
      ],
      'en',
    ),
  ).toBe('"New conversation" · Recent question: Question · Recent answer: Answer');
  expect(
    chatMemoryText(
      '問答',
      [
        { role: 'user', text: '問題一', status: 'done' },
        { role: 'assistant', text: '最終回答', status: 'done' },
      ],
      'zh-Hant',
    ),
  ).toBe('《問答》 · 最近提問：問題一 · 最近回答：最終回答');
  expect(chatMemoryText('', [], 'en')).toBe('');
});
