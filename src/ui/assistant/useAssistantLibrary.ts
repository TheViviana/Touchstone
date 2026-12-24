import { useSyncExternalStore } from 'react';
import { memoryStore, profileStore, promptLibrary, skillLibrary, verdictRecords } from '@services';
import type {
  AssistantScope,
  LibraryPrompt,
  MemoryEntry,
  SkillItem,
  UserProfile,
  VerdictRecord,
} from '@services';

export function useScopePrompts(scope: AssistantScope): LibraryPrompt[] {
  return useSyncExternalStore(promptLibrary.subscribe, () => promptLibrary.get(scope));
}

export function useScopeMemories(scope: AssistantScope): MemoryEntry[] {
  return useSyncExternalStore(memoryStore.subscribe, () => memoryStore.get(scope));
}

export function useSkills(): SkillItem[] {
  return useSyncExternalStore(skillLibrary.subscribe, () => skillLibrary.list());
}

export function useUserProfile(): UserProfile {
  return useSyncExternalStore(profileStore.subscribe, () => profileStore.get());
}

export function useVerdictRecords(): Record<string, VerdictRecord> {
  return useSyncExternalStore(verdictRecords.subscribe, () => verdictRecords.all());
}
