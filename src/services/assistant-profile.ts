/** 个人资料：用户名与问候语模板，保存在本机 localStorage，渲染规则在 `@kernel`。 */
import { DEFAULT_GREETING, DEFAULT_PROFILE } from '@kernel';
import type { UserProfile } from '@kernel';
import { createLocalStore } from './local-store';
import { str } from './assistant-common';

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
