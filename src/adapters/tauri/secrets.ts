import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { toTouchstoneError } from '@kernel';
import type { SecretStore } from '@ports';
import type { InvokeFn } from './fs';

/**
 * 每种凭据只在这里登记一次命令名（字面量保持可静态扫描：`gate:ipc` 依赖它核对前后端一致）。
 */
const KEY_COMMANDS = {
  llm: { status: 'llm_key_status', set: 'llm_key_set', clear: 'llm_key_clear' },
  mineru: { status: 'mineru_key_status', set: 'mineru_key_set', clear: 'mineru_key_clear' },
  image: { status: 'image_key_status', set: 'image_key_set', clear: 'image_key_clear' },
  tts: { status: 'tts_key_status', set: 'tts_key_set', clear: 'tts_key_clear' },
  stt: { status: 'stt_key_status', set: 'stt_key_set', clear: 'stt_key_clear' },
} as const;

type KeyKind = keyof typeof KEY_COMMANDS;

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

  const has = async (kind: KeyKind): Promise<boolean> =>
    Boolean(await call<boolean>(KEY_COMMANDS[kind].status, {}));
  const set = async (kind: KeyKind, key: string): Promise<void> => {
    await call<null>(KEY_COMMANDS[kind].set, { key });
  };
  const clear = async (kind: KeyKind): Promise<void> => {
    await call<null>(KEY_COMMANDS[kind].clear, {});
  };

  return {
    hasLlmKey: () => has('llm'),
    setLlmKey: (key) => set('llm', key),
    clearLlmKey: () => clear('llm'),
    hasMineruKey: () => has('mineru'),
    setMineruKey: (key) => set('mineru', key),
    clearMineruKey: () => clear('mineru'),
    hasImageKey: () => has('image'),
    setImageKey: (key) => set('image', key),
    clearImageKey: () => clear('image'),
    hasTtsKey: () => has('tts'),
    setTtsKey: (key) => set('tts', key),
    clearTtsKey: () => clear('tts'),
    hasSttKey: () => has('stt'),
    setSttKey: (key) => set('stt', key),
    clearSttKey: () => clear('stt'),
  };
}
