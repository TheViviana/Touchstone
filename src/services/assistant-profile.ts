/** 个人资料：用户名与问候语模板，保存在本机键值存储，渲染规则在 `@kernel`。 */
import type { KeyValueStore } from '@ports';
import { DEFAULT_GREETING, DEFAULT_PROFILE } from '@kernel';
import type { Locale, UserProfile } from '@kernel';
import { createLocalStore } from './local-store';
import { str } from './assistant-common';

type LocaleSource = Locale | (() => Locale);

export interface ProfileStore {
  subscribe(listener: () => void): () => void;
  get(): UserProfile;
  save(input: { name?: string; greeting?: string }): UserProfile;
}

export function createProfileStore(backend: KeyValueStore, locale?: LocaleSource): ProfileStore {
  // 注入 locale 来源（组合根）后空问候保持空，展示层按当前语言取默认模板；
  // 未注入时保留旧默认回落，兼容既有直接调用与测试。
  const localized = locale !== undefined;
  const fallbackGreeting = (): string => (localized ? '' : DEFAULT_GREETING);
  const emptyProfile = (): UserProfile =>
    localized ? { name: '', greeting: '' } : { ...DEFAULT_PROFILE };

  const profileStoreData = createLocalStore<UserProfile>(
    backend,
    'touchstone.profile.v1',
    emptyProfile,
    (value) => {
      const raw = (value ?? {}) as Partial<UserProfile>;
      return {
        name: str(raw.name, 40),
        greeting: str(raw.greeting, 200) || fallbackGreeting(),
      };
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
        greeting: str(input.greeting, 200) || fallbackGreeting(),
      });
    },
  };
}
