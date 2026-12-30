/**
 * 助手资料库：两套界面各自的长期提示词与全局技能库。
 * 全部保存在本机键值存储，不依赖外部服务；通过订阅让设置页、写作与对话界面同步。
 * 回忆库见 `assistant-memory`，个人资料见 `assistant-profile`，纯文本规则在 `@kernel` 的 assistant-text。
 */
import type { KeyValueStore } from '@ports';
import {
  DEFAULT_LOCALE,
  TouchstoneError,
  builtinSkills,
  parseImportedMarkdown,
  translate,
} from '@kernel';
import type { Locale, MessageKey } from '@kernel';
import { createLocalStore } from './local-store';
import { nowIso, nextId, str } from './assistant-common';
import type { AssistantScope } from './assistant-common';

type LocaleSource = Locale | (() => Locale);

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
  get(scope: AssistantScope, locale?: Locale): LibraryPrompt[];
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
  list(locale?: Locale): SkillItem[];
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

export interface PromptState {
  editor: LibraryPrompt[];
  chat: LibraryPrompt[];
}

interface LocalizedText {
  readonly name: string;
  readonly description: string;
  readonly content: string;
}

interface PromptSeed {
  readonly scope: AssistantScope;
  readonly id: string;
  readonly locales: Readonly<Record<Locale, LocalizedText>>;
}

const PROMPT_SEED_IDS: ReadonlyArray<{ scope: AssistantScope; id: string }> = [
  { scope: 'editor', id: 'builtin-editor-polish' },
  { scope: 'editor', id: 'builtin-editor-condense' },
  { scope: 'chat', id: 'builtin-chat-cite' },
  { scope: 'chat', id: 'builtin-chat-brief' },
];

function promptSeedKey(id: string, field: 'name' | 'description' | 'content'): MessageKey {
  return `builtinPrompt.${id}.${field}` as MessageKey;
}

function promptSeedLocales(id: string): Readonly<Record<Locale, LocalizedText>> {
  const text = (locale: Locale): LocalizedText => ({
    name: translate(locale, promptSeedKey(id, 'name')),
    description: translate(locale, promptSeedKey(id, 'description')),
    content: translate(locale, promptSeedKey(id, 'content')),
  });
  return { 'zh-Hans': text('zh-Hans'), 'zh-Hant': text('zh-Hant'), en: text('en') };
}

const PROMPT_SEEDS: readonly PromptSeed[] = PROMPT_SEED_IDS.map(({ scope, id }) => ({
  scope,
  id,
  locales: promptSeedLocales(id),
}));

const PROMPT_SEED_BY_ID = new Map(PROMPT_SEEDS.map((seed) => [seed.id, seed]));

/** 默认提示词种子：新装按 locale 生成；历史存储读取时仅对未编辑的内置种子做展示层本地化。 */
export function defaultPrompts(locale: Locale = DEFAULT_LOCALE): PromptState {
  const at = '2026-01-01T00:00:00.000Z';
  const seed = (scope: AssistantScope, id: string): LibraryPrompt => {
    const text = PROMPT_SEED_BY_ID.get(id)!.locales[locale];
    return {
      id,
      scope,
      name: text.name,
      description: text.description,
      content: text.content,
      source: 'manual',
      createdAt: at,
      updatedAt: at,
    };
  };
  return {
    editor: PROMPT_SEEDS.filter((item) => item.scope === 'editor').map((item) =>
      seed('editor', item.id),
    ),
    chat: PROMPT_SEEDS.filter((item) => item.scope === 'chat').map((item) => seed('chat', item.id)),
  };
}

function isPristineSeedPrompt(item: LibraryPrompt, seed: PromptSeed): boolean {
  return (Object.keys(seed.locales) as Locale[]).some((locale) => {
    const text = seed.locales[locale];
    return (
      item.name === text.name &&
      item.description === text.description &&
      item.content === text.content
    );
  });
}

function localizePrompt(item: LibraryPrompt, locale: Locale): LibraryPrompt {
  const seed = PROMPT_SEED_BY_ID.get(item.id);
  if (!seed || seed.scope !== item.scope) return item;
  if (!isPristineSeedPrompt(item, seed)) return item;
  const text = seed.locales[locale];
  if (
    item.name === text.name &&
    item.description === text.description &&
    item.content === text.content
  ) {
    return item;
  }
  return { ...item, name: text.name, description: text.description, content: text.content };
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

function readLocale(source: LocaleSource | undefined): Locale {
  if (source === undefined) return DEFAULT_LOCALE;
  return typeof source === 'function' ? source() : source;
}

export function createPromptLibrary(
  backend: KeyValueStore,
  locale: LocaleSource = DEFAULT_LOCALE,
): PromptLibrary {
  const promptStore = createLocalStore<PromptState>(
    backend,
    'touchstone.prompts.v1',
    () => defaultPrompts(readLocale(locale)),
    (value) => {
      const source = (value ?? {}) as Partial<Record<AssistantScope, unknown>>;
      return {
        editor: parsePromptList('editor', source.editor),
        chat: parsePromptList('chat', source.chat),
      };
    },
  );

  // useSyncExternalStore 要求快照在存储与 locale 均未变时引用稳定；按 (base 引用, locale) 缓存。
  const localizedCache: Partial<
    Record<
      AssistantScope,
      { base: readonly LibraryPrompt[]; lists: Partial<Record<Locale, LibraryPrompt[]>> }
    >
  > = {};

  function localizedPrompts(scope: AssistantScope, requested: Locale): LibraryPrompt[] {
    const base = promptStore.get()[scope];
    let cache = localizedCache[scope];
    if (cache?.base !== base) {
      cache = { base, lists: {} };
      localizedCache[scope] = cache;
    }
    const cached = cache.lists[requested];
    if (cached) return cached;
    const list = base.map((item) => localizePrompt(item, requested));
    cache.lists[requested] = list;
    return list;
  }

  const library: PromptLibrary = {
    subscribe: promptStore.subscribe,
    get(scope: AssistantScope, requestedLocale: Locale = DEFAULT_LOCALE): LibraryPrompt[] {
      return localizedPrompts(scope, requestedLocale);
    },
    save(scope, input): LibraryPrompt {
      const name = input.name.trim().slice(0, 120);
      const content = input.content.trim().slice(0, 12000);
      if (!name || !content) {
        throw new TouchstoneError('STATE_INVALID', 'Prompt name and content cannot be empty');
      }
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

/** 内置技能由 kernel 按 locale 派生、只读合并进列表，不写入用户键值存储（ADR 0091）。 */
function builtinSkillItems(locale: Locale): SkillItem[] {
  return builtinSkills(locale).map((skill) => ({
    id: skill.id,
    name: skill.name,
    description: skill.description,
    content: skill.content,
    source: 'builtin',
    allowGeneral: skill.allowGeneral,
    createdAt: BUILTIN_SKILL_AT,
    updatedAt: BUILTIN_SKILL_AT,
  }));
}

function isBuiltinSkillId(id: string): boolean {
  return builtinSkills().some((skill) => skill.id === id);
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

  // useSyncExternalStore 要求 list() 的返回引用在存储与 locale 均未变时保持稳定，否则界面会无限重渲染。
  const mergedCache: Partial<Record<Locale, { base: readonly SkillItem[]; list: SkillItem[] }>> =
    {};

  const library: SkillLibrary = {
    subscribe: skillStore.subscribe,
    list(requestedLocale: Locale = DEFAULT_LOCALE): SkillItem[] {
      // 用户技能在前、内置技能在后；内置项不落盘，删除/改名/自定义技能不影响它。
      const base = skillStore.get().skills;
      const cached = mergedCache[requestedLocale];
      if (cached?.base === base) return cached.list;
      const list = [...base, ...builtinSkillItems(requestedLocale)];
      mergedCache[requestedLocale] = { base, list };
      return list;
    },
    save(input): SkillItem {
      if (input.id && isBuiltinSkillId(input.id)) {
        throw new TouchstoneError('STATE_INVALID', 'Built-in skills cannot be modified');
      }
      const name = input.name.trim().slice(0, 120);
      const content = input.content.trim().slice(0, 16000);
      if (!name || !content) {
        throw new TouchstoneError('STATE_INVALID', 'Skill name and content cannot be empty');
      }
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
        throw new TouchstoneError('STATE_INVALID', 'Built-in skills cannot be deleted');
      }
      skillStore.update((current) => ({
        skills: current.skills.filter((item) => item.id !== id),
      }));
    },
  };
  return library;
}
