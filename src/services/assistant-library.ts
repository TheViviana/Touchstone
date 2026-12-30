/**
 * 助手资料库：两套界面各自的长期提示词与全局技能库。
 * 全部保存在本机键值存储，不依赖外部服务；通过订阅让设置页、写作与对话界面同步。
 * 回忆库见 `assistant-memory`，个人资料见 `assistant-profile`，纯文本规则在 `@kernel` 的 assistant-text。
 */
import type { KeyValueStore } from '@ports';
import { BUILTIN_SKILLS, TouchstoneError, parseImportedMarkdown } from '@kernel';
import { createLocalStore } from './local-store';
import { nowIso, nextId, str } from './assistant-common';
import type { AssistantScope } from './assistant-common';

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

export interface SkillItem {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly content: string;
  readonly source: 'manual' | 'import' | 'builtin';
  /** 选中该技能时允许无知识库命中直达模型，并改用通用对话系统提示词（ADR 0091）。 */
  readonly allowGeneral: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PromptLibrary {
  subscribe(listener: () => void): () => void;
  get(scope: AssistantScope): LibraryPrompt[];
  save(
    scope: AssistantScope,
    input: {
      id?: string;
      name: string;
      content: string;
      description?: string;
      source?: 'manual' | 'import';
    },
  ): LibraryPrompt;
  importMarkdown(scope: AssistantScope, filename: string, text: string): LibraryPrompt;
  remove(scope: AssistantScope, id: string): void;
}

export interface SkillLibrary {
  subscribe(listener: () => void): () => void;
  list(): SkillItem[];
  save(input: {
    id?: string;
    name: string;
    description?: string;
    content: string;
    source?: 'manual' | 'import';
    allowGeneral?: boolean;
  }): SkillItem;
  importMarkdown(filename: string, text: string): SkillItem;
  remove(id: string): void;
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

export function createPromptLibrary(backend: KeyValueStore): PromptLibrary {
  const promptStore = createLocalStore<PromptState>(
    backend,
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

  const library: PromptLibrary = {
    subscribe: promptStore.subscribe,
    get(scope: AssistantScope): LibraryPrompt[] {
      return promptStore.get()[scope];
    },
    save(scope, input): LibraryPrompt {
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
      return library.save(scope, {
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
  return library;
}

interface SkillState {
  skills: SkillItem[];
}

const BUILTIN_SKILL_AT = '2026-01-01T00:00:00.000Z';

/** 内置技能由 kernel 常量提供、只读合并进列表，不写入用户键值存储（ADR 0091）。 */
const BUILTIN_SKILL_ITEMS: readonly SkillItem[] = BUILTIN_SKILLS.map((skill) => ({
  id: skill.id,
  name: skill.name,
  description: skill.description,
  content: skill.content,
  source: 'builtin',
  allowGeneral: skill.allowGeneral,
  createdAt: BUILTIN_SKILL_AT,
  updatedAt: BUILTIN_SKILL_AT,
}));

function isBuiltinSkillId(id: string): boolean {
  return BUILTIN_SKILLS.some((skill) => skill.id === id);
}

export function createSkillLibrary(backend: KeyValueStore): SkillLibrary {
  const skillStore = createLocalStore<SkillState>(
    backend,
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
          const id = str(source.id, 80) || nextId('skill');
          // 内置技能只读合并，若旧数据里出现同 id 条目则忽略，避免列表重复。
          if (isBuiltinSkillId(id)) return null;
          return {
            id,
            name,
            description: str(source.description, 300),
            content,
            source: source.source === 'import' ? 'import' : 'manual',
            allowGeneral: source.allowGeneral === true,
            createdAt: str(source.createdAt, 40) || at,
            updatedAt: at,
          };
        })
        .filter((item): item is SkillItem => item !== null);
      return { skills };
    },
  );

  // useSyncExternalStore 要求 list() 的返回引用在存储未变时保持稳定，否则界面会无限重渲染。
  let merged: { base: readonly SkillItem[]; list: SkillItem[] } | null = null;

  const library: SkillLibrary = {
    subscribe: skillStore.subscribe,
    list(): SkillItem[] {
      // 用户技能在前、内置技能在后；内置项不落盘，删除/改名/自定义技能不影响它。
      const base = skillStore.get().skills;
      if (merged?.base !== base) merged = { base, list: [...base, ...BUILTIN_SKILL_ITEMS] };
      return merged.list;
    },
    save(input): SkillItem {
      if (input.id && isBuiltinSkillId(input.id)) {
        throw new TouchstoneError('STATE_INVALID', '内置技能不可修改');
      }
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
        allowGeneral: input.allowGeneral ?? existing?.allowGeneral ?? false,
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
      return library.save({ ...parseImportedMarkdown(text, filename), source: 'import' });
    },
    remove(id: string): void {
      if (isBuiltinSkillId(id)) {
        throw new TouchstoneError('STATE_INVALID', '内置技能不可删除');
      }
      skillStore.update((current) => ({
        skills: current.skills.filter((item) => item.id !== id),
      }));
    },
  };
  return library;
}
