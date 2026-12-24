/**
 * 设置服务（services 层）：把本地凭据的写操作与校验收口给界面，
 * 界面只知道「是否已配置」，拿不到也传不出已保存的 Key（ADR 0036）。
 */
import { TouchstoneError, toTouchstoneError } from '@kernel';
import type { SecretStore } from '@ports';

export type LlmKeyStatus = 'configured' | 'missing';

export interface SettingsService {
  llmKeyStatus(): Promise<LlmKeyStatus>;
  saveLlmKey(key: string): Promise<void>;
  clearLlmKey(): Promise<void>;
}

export interface SettingsServiceDeps {
  readonly secrets: SecretStore;
}

export const MAX_LLM_KEY_BYTES = 4096;
const CONTROL_CHARS = /\p{Cc}/u;

/** 与 Rust 侧 `secret_store::normalize_key` 同口径：去空白、拒空串/控制字符/超长值。 */
export function normalizeLlmKey(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === '') {
    throw new TouchstoneError('STATE_INVALID', 'API Key 不能为空');
  }
  if (new TextEncoder().encode(trimmed).length > MAX_LLM_KEY_BYTES || CONTROL_CHARS.test(trimmed)) {
    throw new TouchstoneError('STATE_INVALID', 'API Key 格式不合法');
  }
  return trimmed;
}

export function createSettingsService(deps: SettingsServiceDeps): SettingsService {
  const mapError = (error: unknown): TouchstoneError => toTouchstoneError(error, 'LLM_AUTH_FAILED');

  return {
    async llmKeyStatus() {
      try {
        return (await deps.secrets.hasLlmKey()) ? 'configured' : 'missing';
      } catch (error) {
        throw mapError(error);
      }
    },

    async saveLlmKey(key) {
      const normalized = normalizeLlmKey(key);
      try {
        await deps.secrets.setLlmKey(normalized);
      } catch (error) {
        throw mapError(error);
      }
    },

    async clearLlmKey() {
      try {
        await deps.secrets.clearLlmKey();
      } catch (error) {
        throw mapError(error);
      }
    },
  };
}
