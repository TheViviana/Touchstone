/**
 * 助手资料库：两套界面各自的长期提示词 / 回忆、全局技能库与用户名问候语。
 * 全部保存在本机 localStorage，不依赖外部服务；通过订阅让设置页、写作与对话界面同步。
 */
import { TouchstoneError } from '@kernel';
import { createLocalStore } from './local-store';

export type AssistantScope = 'editor' | 'chat';

export interface LibraryPrompt {
  readonly id: string;
  readonly scope: AssistantScope;
  readonly name: string;
  readonly description: string;
  readonly content: string;
  readonly source: 'manual' | 'import';
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface MemoryEntry {
  readonly id: string;
  readonly scope: AssistantScope;
  readonly text: string;
  readonly source: 'auto' | 'collected';
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SkillItem {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly content: string;
  readonly source: 'manual' | 'import';
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UserProfile {
  readonly name: string;
  readonly greeting: string;
}

export const DEFAULT_GREETING = '你好，{{name}}，今天想整理什么？';
export const DEFAULT_PROFILE: UserProfile = { name: '', greeting: DEFAULT_GREETING };
const MAX_MEMORIES = 12;
const MAX_CONTEXT_CHARS = 4000;
const nowIso = (): string => new Date().toISOString();
const nextId = (prefix: string): string =>
  `${prefix}-${globalThis.crypto?.randomUUID?.().slice(0, 8) ?? Math.random().toString(36).slice(2, 10)}`;
const str = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

export interface ImportedMarkdown {
  name: string;
  description: string;
  content: string;
}

/** 读取 .md 作为提示词/技能：frontmatter 的 name|title/description 优先，其次 # 标题或文件名。 */
export function parseImportedMarkdown(text: string, filename: string): ImportedMarkdown {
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
  const name = metaName || heading?.[1]?.trim() || fallbackName || '未命名';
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

interface PromptState {
  editor: LibraryPrompt[];
  chat: LibraryPrompt[];
}

function defaultPrompts(): PromptState {
  const at = '2026-01-01T00:00:00.000Z';
  const seed = (
    scope: AssistantScope,
    id: string,
    name: string,
    description: string,
    content: string,
  ): LibraryPrompt => ({
    id,
    scope,
    name,
    description,
    content,
    source: 'manual',
    createdAt: at,
    updatedAt: at,
  });
  return {
    editor: [
      seed(
        'editor',
        'builtin-editor-polish',
        '校对润色',
        '修正错别字与语病',
        '修正错别字、标点与语病，保持原意、术语和 Markdown 结构，只输出润色后的完整正文。',
      ),
      seed(
        'editor',
        'builtin-editor-condense',
        '精简改写',
        '压缩冗余表达',
        '保留事实、数字、引用与 Markdown 结构，压缩冗余表达，只输出改写后的完整正文。',
      ),
    ],
    chat: [
      seed(
        'chat',
        'builtin-chat-cite',
        '严谨引用',
        '严格依据参考资料作答',
        '严格依据参考资料回答，每个关键结论标注引用编号，资料不足时明确说明未提及。',
      ),
      seed(
        'chat',
        'builtin-chat-brief',
        '要点归纳',
        '先结论后要点',
        '先给一句结论，再用不超过 5 条要点归纳，保留引用编号，不编造资料外事实。',
      ),
    ],
  };
}

function parsePromptList(scope: AssistantScope, value: unknown): LibraryPrompt[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item): LibraryPrompt | null => {
      const raw = (item ?? {}) as Partial<LibraryPrompt>;
      const name = str(raw.name, 120);
      const content = str(raw.content, 12000);
      if (!name || !content) return null;
      const at = str(raw.updatedAt, 40) || nowIso();
      return {
        id: str(raw.id, 80) || nextId('prompt'),
        scope,
        name,
        description: str(raw.description, 300),
        content,
        source: raw.source === 'import' ? 'import' : 'manual',
        createdAt: str(raw.createdAt, 40) || at,
        updatedAt: at,
      };
    })
    .filter((item): item is LibraryPrompt => item !== null);
}

const promptStore = createLocalStore<PromptState>(
  'touchstone.prompts.v1',
  defaultPrompts,
  (value) => {
    const source = (value ?? {}) as Partial<Record<AssistantScope, unknown>>;
    return {
      editor: parsePromptList('editor', source.editor),
      chat: parsePromptList('chat', source.chat),
    };
  },
);

export const promptLibrary = {
  subscribe: promptStore.subscribe,
  get(scope: AssistantScope): LibraryPrompt[] {
    return promptStore.get()[scope];
  },
  save(
    scope: AssistantScope,
    input: {
      id?: string;
      name: string;
      content: string;
      description?: string;
      source?: 'manual' | 'import';
    },
  ): LibraryPrompt {
    const name = input.name.trim().slice(0, 120);
    const content = input.content.trim().slice(0, 12000);
    if (!name || !content) throw new TouchstoneError('STATE_INVALID', '提示词名称和内容不能为空');
    const state = promptStore.get();
    const existing = input.id ? state[scope].find((item) => item.id === input.id) : undefined;
    const at = nowIso();
    const saved: LibraryPrompt = {
      id: existing?.id ?? nextId('prompt'),
      scope,
      name,
      description: (input.description ?? existing?.description ?? '').trim().slice(0, 300),
      content,
      source: input.source ?? existing?.source ?? 'manual',
      createdAt: existing?.createdAt ?? at,
      updatedAt: at,
    };
    promptStore.update((current) => ({
      ...current,
      [scope]: existing
        ? current[scope].map((item) => (item.id === existing.id ? saved : item))
        : [saved, ...current[scope]],
    }));
    return saved;
  },
  importMarkdown(scope: AssistantScope, filename: string, text: string): LibraryPrompt {
    return promptLibrary.save(scope, {
      ...parseImportedMarkdown(text, filename),
      source: 'import',
    });
  },
  remove(scope: AssistantScope, id: string): void {
    promptStore.update((current) => ({
      ...current,
      [scope]: current[scope].filter((item) => item.id !== id),
    }));
  },
};

export type MemoryState = Record<AssistantScope, MemoryEntry[]>;

function parseMemoryList(scope: AssistantScope, value: unknown): MemoryEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item): MemoryEntry | null => {
      const raw = (item ?? {}) as Partial<MemoryEntry>;
      const text = str(raw.text, 1000);
      if (!text) return null;
      const at = str(raw.updatedAt, 40) || nowIso();
      return {
        id: str(raw.id, 80) || nextId('mem'),
        scope,
        text,
        source: raw.source === 'auto' ? 'auto' : 'collected',
        createdAt: str(raw.createdAt, 40) || at,
        updatedAt: at,
      };
    })
    .filter((item): item is MemoryEntry => item !== null)
    .slice(0, MAX_MEMORIES);
}

const memoryStoreData = createLocalStore<MemoryState>(
  'touchstone.memories.v1',
  () => ({ editor: [], chat: [] }),
  (value) => {
    const source = (value ?? {}) as Partial<Record<AssistantScope, unknown>>;
    return {
      editor: parseMemoryList('editor', source.editor),
      chat: parseMemoryList('chat', source.chat),
    };
  },
);

export const memoryStore = {
  subscribe: memoryStoreData.subscribe,
  get(scope: AssistantScope): MemoryEntry[] {
    return memoryStoreData.get()[scope];
  },
  setAuto(scope: AssistantScope, text: string): void {
    const clean = text.trim().slice(0, 1000);
    if (!clean) return;
    const state = memoryStoreData.get();
    const existing = state[scope].find((item) => item.source === 'auto');
    if (existing?.text === clean) return;
    const at = nowIso();
    const entry: MemoryEntry = {
      id: existing?.id ?? `auto-${scope}`,
      scope,
      text: clean,
      source: 'auto',
      createdAt: existing?.createdAt ?? at,
      updatedAt: at,
    };
    memoryStoreData.update((current) => ({
      ...current,
      [scope]: [entry, ...current[scope].filter((item) => item.source !== 'auto')].slice(
        0,
        MAX_MEMORIES,
      ),
    }));
  },
  collect(scope: AssistantScope, text: string): MemoryEntry | null {
    const clean = text.trim().slice(0, 1000);
    if (!clean) return null;
    const state = memoryStoreData.get();
    const duplicate = state[scope].find(
      (item) => item.source === 'collected' && item.text === clean,
    );
    if (duplicate) return duplicate;
    const at = nowIso();
    const entry: MemoryEntry = {
      id: nextId('mem'),
      scope,
      text: clean,
      source: 'collected',
      createdAt: at,
      updatedAt: at,
    };
    memoryStoreData.update((current) => ({
      ...current,
      [scope]: [entry, ...current[scope]].slice(0, MAX_MEMORIES),
    }));
    return entry;
  },
  remove(scope: AssistantScope, id: string): void {
    memoryStoreData.update((current) => ({
      ...current,
      [scope]: current[scope].filter((item) => item.id !== id),
    }));
  },
  context(scope: AssistantScope): string {
    return memoryStoreData
      .get()
      [scope].map((item) => `- ${item.text}`)
      .join('\n')
      .slice(0, MAX_CONTEXT_CHARS);
  },
};

interface SkillState {
  skills: SkillItem[];
}

const skillStore = createLocalStore<SkillState>(
  'touchstone.skills.v1',
  () => ({ skills: [] }),
  (value) => {
    const raw = (value ?? {}) as { skills?: unknown };
    const skills = (Array.isArray(raw.skills) ? raw.skills : [])
      .map((item): SkillItem | null => {
        const source = (item ?? {}) as Partial<SkillItem>;
        const name = str(source.name, 120);
        const content = str(source.content, 16000);
        if (!name || !content) return null;
        const at = str(source.updatedAt, 40) || nowIso();
        return {
          id: str(source.id, 80) || nextId('skill'),
          name,
          description: str(source.description, 300),
          content,
          source: source.source === 'import' ? 'import' : 'manual',
          createdAt: str(source.createdAt, 40) || at,
          updatedAt: at,
        };
      })
      .filter((item): item is SkillItem => item !== null);
    return { skills };
  },
);

export const skillLibrary = {
  subscribe: skillStore.subscribe,
  list(): SkillItem[] {
    return skillStore.get().skills;
  },
  save(input: {
    id?: string;
    name: string;
    description?: string;
    content: string;
    source?: 'manual' | 'import';
  }): SkillItem {
    const name = input.name.trim().slice(0, 120);
    const content = input.content.trim().slice(0, 16000);
    if (!name || !content) throw new TouchstoneError('STATE_INVALID', '技能名称和内容不能为空');
    const existing = input.id
      ? skillStore.get().skills.find((item) => item.id === input.id)
      : undefined;
    const at = nowIso();
    const saved: SkillItem = {
      id: existing?.id ?? nextId('skill'),
      name,
      description: (input.description ?? existing?.description ?? '').trim().slice(0, 300),
      content,
      source: input.source ?? existing?.source ?? 'manual',
      createdAt: existing?.createdAt ?? at,
      updatedAt: at,
    };
    skillStore.update((current) => ({
      skills: existing
        ? current.skills.map((item) => (item.id === existing.id ? saved : item))
        : [saved, ...current.skills],
    }));
    return saved;
  },
  importMarkdown(filename: string, text: string): SkillItem {
    return skillLibrary.save({ ...parseImportedMarkdown(text, filename), source: 'import' });
  },
  remove(id: string): void {
    skillStore.update((current) => ({ skills: current.skills.filter((item) => item.id !== id) }));
  },
};

const profileStoreData = createLocalStore<UserProfile>(
  'touchstone.profile.v1',
  () => ({ ...DEFAULT_PROFILE }),
  (value) => {
    const raw = (value ?? {}) as Partial<UserProfile>;
    return { name: str(raw.name, 40), greeting: str(raw.greeting, 200) || DEFAULT_GREETING };
  },
);

export const profileStore = {
  subscribe: profileStoreData.subscribe,
  get(): UserProfile {
    return profileStoreData.get();
  },
  save(input: { name?: string; greeting?: string }): UserProfile {
    return profileStoreData.set({
      name: str(input.name, 40),
      greeting: str(input.greeting, 200) || DEFAULT_GREETING,
    });
  },
};

export function formatGreeting(profile: UserProfile): string {
  const template = profile.greeting.trim() || DEFAULT_GREETING;
  const rendered = template
    .replace(/\{\{\s*name\s*\}\}/g, profile.name.trim())
    .replace(/\s+([，,])/g, '$1')
    .replace(/，\s*，/g, '，')
    .replace(/^[，,]\s*|\s*[，,]$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return rendered || DEFAULT_GREETING;
}

export function editorMemoryText(input: {
  title: string;
  body: string;
  tags: readonly string[];
}): string {
  const body = input.body.replace(/^---[\s\S]*?---\n?/, '').trim();
  const headings = [...body.matchAll(/^#{1,6}\s+(.+)$/gm)]
    .map((match) => match[1]!.trim())
    .slice(0, 3);
  const firstLine = body
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line !== '' && !line.startsWith('#'));
  const parts = [`《${input.title.trim() || '未命名笔记'}》`, `${body.length} 字`];
  if (headings.length > 0) parts.push(`章节：${headings.join('、')}`);
  if (input.tags.length > 0) parts.push(`标签：${input.tags.map((tag) => `#${tag}`).join(' ')}`);
  if (firstLine) parts.push(`摘要：${firstLine.slice(0, 60)}`);
  return parts.join(' · ');
}

export function chatMemoryText(
  title: string,
  messages: ReadonlyArray<{ role: 'user' | 'assistant'; text: string; status?: string }>,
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
  const parts = [`《${title.trim() || '新对话'}》`];
  if (user) parts.push(`最近提问：${user.slice(0, 80)}`);
  if (assistant) parts.push(`最近回答：${assistant.slice(0, 80)}`);
  return parts.join(' · ');
}
