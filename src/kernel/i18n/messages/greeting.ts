import type { MessageCatalog } from '../types';

/** greeting.* · 默认问候语、导入回退与自动回忆摘要标签。 */
export const greetingMessages = {
  'greeting.default': [
    '你好，{{name}}，今天想整理什么？',
    '你好，{{name}}，今天想整理什麼？',
    'Hello, {{name}}, what would you like to organize today?',
  ],
  'assistant.import.untitled': ['未命名', '未命名', 'Untitled'],
  'memory.title': ['《{title}》', '《{title}》', '"{title}"'],
  'memory.editor.length': ['{count} 字', '{count} 字', '{count} character|{count} characters'],
  'memory.editor.headings': ['章节：{headings}', '章節：{headings}', 'Sections: {headings}'],
  'memory.editor.headingsSeparator': ['、', '、', ', '],
  'memory.editor.tags': ['标签：{tags}', '標籤：{tags}', 'Tags: {tags}'],
  'memory.editor.summary': ['摘要：{summary}', '摘要：{summary}', 'Summary: {summary}'],
  'memory.editor.untitled': ['未命名笔记', '未命名筆記', 'Untitled note'],
  'memory.chat.untitled': ['新对话', '新對話', 'New conversation'],
  'memory.chat.user': ['最近提问：{text}', '最近提問：{text}', 'Recent question: {text}'],
  'memory.chat.assistant': ['最近回答：{text}', '最近回答：{text}', 'Recent answer: {text}'],
} as const satisfies MessageCatalog;
