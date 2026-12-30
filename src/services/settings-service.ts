/**
 * 设置服务（services 层）：把本地凭据的写操作、配置校验与读写收口给界面，
 * 界面只知道「是否已配置」，拿不到也传不出已保存的 Key（ADR 0036）。
 */
import { TouchstoneError, toTouchstoneError } from '@kernel';
import type { AppConfigStore, AppConfigValues, SecretStore } from '@ports';

export type LlmKeyStatus = 'configured' | 'missing';

export interface SettingsService {
  llmKeyStatus(): Promise<LlmKeyStatus>;
  saveLlmKey(key: string): Promise<void>;
  clearLlmKey(): Promise<void>;
  mineruKeyStatus(): Promise<LlmKeyStatus>;
  saveMineruKey(key: string): Promise<void>;
  clearMineruKey(): Promise<void>;
  imageKeyStatus(): Promise<LlmKeyStatus>;
  saveImageKey(key: string): Promise<void>;
  clearImageKey(): Promise<void>;
  ttsKeyStatus(): Promise<LlmKeyStatus>;
  saveTtsKey(key: string): Promise<void>;
  clearTtsKey(): Promise<void>;
  sttKeyStatus(): Promise<LlmKeyStatus>;
  saveSttKey(key: string): Promise<void>;
  clearSttKey(): Promise<void>;
  loadConfig(): Promise<AppConfigValues>;
  saveConfig(values: AppConfigValues): Promise<AppConfigValues>;
  /** 读取 oMLX `/v1/models` 供设置页选择；不可用时抛领域错误。 */
  listLlmModels?(): Promise<string[]>;
}

export interface SettingsServiceDeps {
  readonly secrets: SecretStore;
  readonly config?: AppConfigStore;
  readonly llmModels?: () => Promise<string[]>;
  /** 配置保存成功后回调（用于同步运行时模型路由等内存态）。 */
  readonly onConfigSaved?: (values: AppConfigValues) => void;
}

export const MAX_LLM_KEY_BYTES = 4096;
const CONTROL_CHARS = /\p{Cc}/u;

/** 与 Rust 侧 `secret_store::normalize_key` 同口径：去空白、拒空串/控制字符/超长值。 */
export function normalizeLlmKey(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === '') {
    throw new TouchstoneError('STATE_INVALID', 'API key cannot be empty');
  }
  if (new TextEncoder().encode(trimmed).length > MAX_LLM_KEY_BYTES || CONTROL_CHARS.test(trimmed)) {
    throw new TouchstoneError('STATE_INVALID', 'Invalid API key format');
  }
  return trimmed;
}

export function createSettingsService(deps: SettingsServiceDeps): SettingsService {
  const mapError = (error: unknown): TouchstoneError => toTouchstoneError(error, 'LLM_AUTH_FAILED');
  const mapConfigError = (error: unknown): TouchstoneError =>
    toTouchstoneError(error, 'CONFIG_INVALID');

  async function keyStatus(probe: () => Promise<boolean>): Promise<LlmKeyStatus> {
    try {
      return (await probe()) ? 'configured' : 'missing';
    } catch (error) {
      throw mapError(error);
    }
  }

  async function saveKey(key: string, write: (value: string) => Promise<void>): Promise<void> {
    const normalized = normalizeLlmKey(key);
    try {
      await write(normalized);
    } catch (error) {
      throw mapError(error);
    }
  }

  async function clearKey(remove: () => Promise<void>): Promise<void> {
    try {
      await remove();
    } catch (error) {
      throw mapError(error);
    }
  }

  return {
    llmKeyStatus: () => keyStatus(() => deps.secrets.hasLlmKey()),
    saveLlmKey: (key) => saveKey(key, (value) => deps.secrets.setLlmKey(value)),
    clearLlmKey: () => clearKey(() => deps.secrets.clearLlmKey()),
    mineruKeyStatus: () => keyStatus(() => deps.secrets.hasMineruKey()),
    saveMineruKey: (key) => saveKey(key, (value) => deps.secrets.setMineruKey(value)),
    clearMineruKey: () => clearKey(() => deps.secrets.clearMineruKey()),
    imageKeyStatus: () => keyStatus(() => deps.secrets.hasImageKey()),
    saveImageKey: (key) => saveKey(key, (value) => deps.secrets.setImageKey(value)),
    clearImageKey: () => clearKey(() => deps.secrets.clearImageKey()),
    ttsKeyStatus: () => keyStatus(() => deps.secrets.hasTtsKey()),
    saveTtsKey: (key) => saveKey(key, (value) => deps.secrets.setTtsKey(value)),
    clearTtsKey: () => clearKey(() => deps.secrets.clearTtsKey()),
    sttKeyStatus: () => keyStatus(() => deps.secrets.hasSttKey()),
    saveSttKey: (key) => saveKey(key, (value) => deps.secrets.setSttKey(value)),
    clearSttKey: () => clearKey(() => deps.secrets.clearSttKey()),

    async loadConfig() {
      if (!deps.config) {
        throw new TouchstoneError(
          'CONFIG_INVALID',
          'Reading configuration is not supported in this environment',
        );
      }
      try {
        return await deps.config.load();
      } catch (error) {
        throw mapConfigError(error);
      }
    },

    async saveConfig(values) {
      if (!deps.config) {
        throw new TouchstoneError(
          'CONFIG_INVALID',
          'Writing configuration is not supported in this environment',
        );
      }
      try {
        const saved = await deps.config.save(values);
        deps.onConfigSaved?.(saved);
        return saved;
      } catch (error) {
        throw mapConfigError(error);
      }
    },

    ...(deps.llmModels
      ? {
          async listLlmModels() {
            try {
              return await deps.llmModels!();
            } catch (error) {
              throw toTouchstoneError(error, 'LLM_UNAVAILABLE');
            }
          },
        }
      : {}),
  };
}
