/**
 * 助手域的服务容器：把提示词、技能、回忆、个人资料与结论记录一次性装配好。
 * 组合根创建一次，界面经 `AppServices` 上下文取用；不再有模块级单例。
 */
import type { KeyValueStore } from '@ports';
import { createProfileStore } from './assistant-profile';
import type { ProfileStore } from './assistant-profile';
import { createPromptLibrary, createSkillLibrary } from './assistant-library';
import type { PromptLibrary, SkillLibrary } from './assistant-library';
import { createMemoryStore } from './assistant-memory';
import type { MemoryStore } from './assistant-memory';
import { createVerdictRecords } from './verdict-records';
import type { VerdictRecords } from './verdict-records';

export interface AssistantStores {
  profileStore: ProfileStore;
  promptLibrary: PromptLibrary;
  skillLibrary: SkillLibrary;
  memoryStore: MemoryStore;
  verdictRecords: VerdictRecords;
}

export function createAssistantStores(backend: KeyValueStore): AssistantStores {
  return {
    profileStore: createProfileStore(backend),
    promptLibrary: createPromptLibrary(backend),
    skillLibrary: createSkillLibrary(backend),
    memoryStore: createMemoryStore(backend),
    verdictRecords: createVerdictRecords(backend),
  };
}
