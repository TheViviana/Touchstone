import { useSyncExternalStore } from 'react';
import type {
  AssistantScope,
  LibraryPrompt,
  MemoryEntry,
  SkillItem,
  UserProfile,
  VerdictRecord,
} from '@services';
import { useServices } from '../shell/services-context';

export function useScopePrompts(scope: AssistantScope): LibraryPrompt[] {
  const { promptLibrary } = useServices().assistant;
  return useSyncExternalStore(promptLibrary.subscribe, () => promptLibrary.get(scope));
}

export function useScopeMemories(scope: AssistantScope): MemoryEntry[] {
  const { memoryStore } = useServices().assistant;
  return useSyncExternalStore(memoryStore.subscribe, () => memoryStore.get(scope));
}

export function useSkills(): SkillItem[] {
  const { skillLibrary } = useServices().assistant;
  return useSyncExternalStore(skillLibrary.subscribe, () => skillLibrary.list());
}

export function useUserProfile(): UserProfile {
  const { profileStore } = useServices().assistant;
  return useSyncExternalStore(profileStore.subscribe, () => profileStore.get());
}

export function useVerdictRecords(): Record<string, VerdictRecord> {
  const { verdictRecords } = useServices().assistant;
  return useSyncExternalStore(verdictRecords.subscribe, () => verdictRecords.all());
}
