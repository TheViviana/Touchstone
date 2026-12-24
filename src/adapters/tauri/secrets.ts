import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { toTouchstoneError } from '@kernel';
import type { SecretStore } from '@ports';
import type { InvokeFn } from './fs';

/** 本地凭据适配器：只传 Key 的写入与状态，Key 明文不返回页面（ADR 0036）。 */
export function createTauriSecretStore(
  invoke: InvokeFn = tauriInvoke as unknown as InvokeFn,
): SecretStore {
  async function call<T>(command: string, args: Record<string, unknown>): Promise<T> {
    try {
      return (await invoke(command, args)) as T;
    } catch (error) {
      throw toTouchstoneError(error, 'LLM_AUTH_FAILED');
    }
  }

  return {
    async hasLlmKey() {
      return Boolean(await call<boolean>('llm_key_status', {}));
    },

    async setLlmKey(key) {
      await call<null>('llm_key_set', { key });
    },

    async clearLlmKey() {
      await call<null>('llm_key_clear', {});
    },

    async hasMineruKey() {
      return Boolean(await call<boolean>('mineru_key_status', {}));
    },

    async setMineruKey(key) {
      await call<null>('mineru_key_set', { key });
    },

    async clearMineruKey() {
      await call<null>('mineru_key_clear', {});
    },
  };
}
