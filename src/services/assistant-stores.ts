/**
 * 助手域的服务容器：把提示词、技能、回忆、个人资料与结论记录一次性装配好。
 * 组合根创建一次，界面经 `AppServices` 上下文取用；不再有模块级单例。
 */
import type { MemoryRecordStore, VerdictRecordStore } from '@ports';
import type { KeyValueStore } from '@ports';
import type { Locale } from '@kernel';
import { createProfileStore } from './assistant-profile';
import type { ProfileStore } from './assistant-profile';
import { createPromptLibrary, createSkillLibrary } from './assistant-library';
import type { PromptLibrary, SkillLibrary } from './assistant-library';
import { createMemoryStore } from './assistant-memory';
import type { MemoryStore, MemoryStoreOptions } from './assistant-memory';
import { createVerdictRecords } from './verdict-records';
import type { VerdictRecords } from './verdict-records';

export interface AssistantStores {
  profileStore: ProfileStore;
  promptLibrary: PromptLibrary;
  skillLibrary: SkillLibrary;
  memoryStore: MemoryStore;
  verdictRecords: VerdictRecords;
}

export interface AssistantStoresOptions {
  /** 工作区文件存储（compose 注入）；缺省时回忆走旧 KV（测试与预览兼容）。 */
  recordStore?: MemoryRecordStore;
  /** 结论记录工作区文件存储（compose 注入）；缺省时退回旧 KV（测试与预览兼容）。 */
  verdictRecordStore?: VerdictRecordStore;
  /** 向量缓存后端；缺省复用 backend。 */
  cache?: KeyValueStore;
  /** 当前界面语言来源（compose 注入）；缺省时默认提示词/资料仍按简体与旧回落行为。 */
  locale?: Locale | (() => Locale);
}

export function createAssistantStores(
  backend: KeyValueStore,
  options: AssistantStoresOptions = {},
): AssistantStores {
  const memoryOptions: MemoryStoreOptions = {
    ...(options.recordStore ? { recordStore: options.recordStore } : {}),
    ...(options.cache ? { cache: options.cache } : {}),
  };
  return {
    profileStore: createProfileStore(backend, options.locale),
    promptLibrary: createPromptLibrary(backend, options.locale),
    skillLibrary: createSkillLibrary(backend),
    memoryStore: createMemoryStore(backend, memoryOptions),
    verdictRecords: createVerdictRecords(
      backend,
      options.verdictRecordStore ? { recordStore: options.verdictRecordStore } : {},
    ),
  };
}
