/**
 * 助手文本规则：导入的 Markdown 解析、问候语渲染与自动回忆摘要。
 * 纯函数、零 IO：服务层只负责存储与订阅，界面只负责展示。
 */
import { DEFAULT_LOCALE, translate } from './i18n';
import type { Locale } from './i18n';

export interface UserProfile {
  readonly name: string;
  readonly greeting: string;
}

export const DEFAULT_GREETING = '你好，{{name}}，今天想整理什么？';
export const DEFAULT_PROFILE: UserProfile = { name: '', greeting: DEFAULT_GREETING };

/** 默认问候语模板（含 `{{name}}` 占位符），按 locale 取三语；简体等于 `DEFAULT_GREETING`。 */
export function defaultGreeting(locale: Locale = DEFAULT_LOCALE): string {
  return translate(locale, 'greeting.default');
}

export interface ImportedMarkdown {
  name: string;
  description: string;
  content: string;
}

/** 读取 .md 作为提示词/技能：frontmatter 的 name|title/description 优先，其次 # 标题或文件名。 */
export function parseImportedMarkdown(
  text: string,
  filename: string,
  locale: Locale = DEFAULT_LOCALE,
): ImportedMarkdown {
  const normalized = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  let body = normalized;
  let metaName = '';
  let metaDescription = '';
  const front = /^---\n([\s\S]*?)\n---\n?/.exec(normalized);
  if (front) {
    body = normalized.slice(front[0].length).trim();
    for (const line of (front[1] ?? '').split('\n')) {
      const match = /^(name|title|description):\s*(.+)$/i.exec(line.trim());
      if (!match) continue;
      if (match[1]!.toLowerCase() === 'description') metaDescription = match[2]!.trim();
      else metaName = match[2]!.replace(/^['"]|['"]$/g, '').trim();
    }
  }
  const heading = /^#\s+(.+)$/m.exec(body);
  const fallbackName = filename.replace(/\.(md|markdown)$/i, '').trim();
  const name =
    metaName ||
    heading?.[1]?.trim() ||
    fallbackName ||
    translate(locale, 'assistant.import.untitled');
  const plain = body
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line !== '' && !line.startsWith('#'));
  return {
    name,
    description: metaDescription || (plain ? plain.slice(0, 80) : ''),
    content: body || normalized,
  };
}

export function formatGreeting(profile: UserProfile, locale: Locale = DEFAULT_LOCALE): string {
  const fallback = defaultGreeting(locale);
  const template = profile.greeting.trim() || fallback;
  const rendered = template
    .replace(/\{\{\s*name\s*\}\}/g, profile.name.trim())
    .replace(/\s+([，,])/g, '$1')
    .replace(/，\s*，/g, '，')
    .replace(/,\s*,/g, ',')
    .replace(/^[，,]\s*|\s*[，,]$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return rendered || fallback;
}

export function editorMemoryText(
  input: {
    title: string;
    body: string;
    tags: readonly string[];
  },
  locale: Locale = DEFAULT_LOCALE,
): string {
  const body = input.body.replace(/^---[\s\S]*?---\n?/, '').trim();
  const headings = [...body.matchAll(/^#{1,6}\s+(.+)$/gm)]
    .map((match) => match[1]!.trim())
    .slice(0, 3);
  const firstLine = body
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line !== '' && !line.startsWith('#'));
  const title = input.title.trim() || translate(locale, 'memory.editor.untitled');
  const parts = [
    translate(locale, 'memory.title', { title }),
    translate(locale, 'memory.editor.length', { count: body.length }),
  ];
  if (headings.length > 0) {
    const separator = translate(locale, 'memory.editor.headingsSeparator');
    parts.push(translate(locale, 'memory.editor.headings', { headings: headings.join(separator) }));
  }
  if (input.tags.length > 0) {
    parts.push(
      translate(locale, 'memory.editor.tags', {
        tags: input.tags.map((tag) => `#${tag}`).join(' '),
      }),
    );
  }
  if (firstLine) {
    parts.push(translate(locale, 'memory.editor.summary', { summary: firstLine.slice(0, 60) }));
  }
  return parts.join(' · ');
}

export function chatMemoryText(
  title: string,
  messages: ReadonlyArray<{ role: 'user' | 'assistant'; text: string; status?: string }>,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const user =
    messages
      .filter((message) => message.role === 'user')
      .at(-1)
      ?.text.trim() ?? '';
  const assistant =
    messages
      .filter(
        (message) =>
          message.role === 'assistant' &&
          (message.status === 'done' || message.status === 'stopped'),
      )
      .map((message) => message.text.trim())
      .filter((text) => text !== '')
      .at(-1) ?? '';
  if (!user && !assistant) return '';
  const displayTitle = title.trim() || translate(locale, 'memory.chat.untitled');
  const parts = [translate(locale, 'memory.title', { title: displayTitle })];
  if (user) parts.push(translate(locale, 'memory.chat.user', { text: user.slice(0, 80) }));
  if (assistant) {
    parts.push(translate(locale, 'memory.chat.assistant', { text: assistant.slice(0, 80) }));
  }
  return parts.join(' · ');
}
