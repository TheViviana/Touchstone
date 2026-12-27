import type { SecretStore } from '@ports';

type SecretKind = 'llm' | 'mineru' | 'image' | 'tts' | 'stt';

/** 浏览器预览/E2E 用的内存凭据存储（T4 · E2）：只保存状态，不落盘，供内存设置服务真实走保存链路。 */
export function createMemorySecretStore(): SecretStore {
  const saved: Partial<Record<SecretKind, string>> = {};
  const has = async (kind: SecretKind): Promise<boolean> => (saved[kind] ?? '') !== '';
  const set = async (kind: SecretKind, value: string): Promise<void> => {
    saved[kind] = value;
  };
  const clear = async (kind: SecretKind): Promise<void> => {
    delete saved[kind];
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
