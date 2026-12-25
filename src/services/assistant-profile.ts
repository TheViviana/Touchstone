/** 个人资料：用户名与问候语模板，保存在本机键值存储，渲染规则在 `@kernel`。 */
import type { KeyValueStore } from '@ports';
import { DEFAULT_GREETING, DEFAULT_PROFILE } from '@kernel';
import type { UserProfile } from '@kernel';
import { createLocalStore } from './local-store';
import { str } from './assistant-common';

export interface ProfileStore {
  subscribe(listener: () => void): () => void;
  get(): UserProfile;
  save(input: { name?: string; greeting?: string }): UserProfile;
}

export function createProfileStore(backend: KeyValueStore): ProfileStore {
  const profileStoreData = createLocalStore<UserProfile>(
    backend,
    'touchstone.profile.v1',
    () => ({ ...DEFAULT_PROFILE }),
    (value) => {
      const raw = (value ?? {}) as Partial<UserProfile>;
      return { name: str(raw.name, 40), greeting: str(raw.greeting, 200) || DEFAULT_GREETING };
    },
  );

  return {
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
}
