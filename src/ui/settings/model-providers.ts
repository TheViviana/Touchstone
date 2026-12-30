import { DEFAULT_LOCALE, translate } from '@kernel';
import type { MessageKey } from '@kernel';

/** 模型服务提供商预设：对齐 AnythingLLM 的「选择提供商 → 自动列模型」，避免手填模型名。 */
export type ProviderKind = 'local' | 'api' | 'custom';

export interface ModelProviderPreset {
  id: string;
  labelKey: MessageKey;
  /** 默认语言展示标签，保留给尚未迁移的调用方（P2 起改用 labelKey + t）。 */
  label: string;
  kind: ProviderKind;
  /** OpenAI 兼容 Base URL；自定义提供商留空，由用户填写。 */
  baseUrl: string;
  hintKey: MessageKey;
  /** 默认语言提示，保留给尚未迁移的调用方（P2 起改用 hintKey + t）。 */
  hint: string;
  apiKeyKey: MessageKey;
}

function preset(
  id: string,
  kind: ProviderKind,
  baseUrl: string,
  labelKey: MessageKey,
  hintKey: MessageKey,
  apiKeyKey: MessageKey,
): ModelProviderPreset {
  return {
    id,
    labelKey,
    label: translate(DEFAULT_LOCALE, labelKey),
    kind,
    baseUrl,
    hintKey,
    hint: translate(DEFAULT_LOCALE, hintKey),
    apiKeyKey,
  };
}

export const MODEL_PROVIDERS: readonly ModelProviderPreset[] = [
  preset(
    'omlx',
    'local',
    'http://127.0.0.1:8000',
    'settings.models.provider.omlx.label',
    'settings.models.provider.omlx.hint',
    'settings.models.provider.omlx.apiKey',
  ),
  preset(
    'ollama',
    'local',
    'http://127.0.0.1:11434',
    'settings.models.provider.ollama.label',
    'settings.models.provider.ollama.hint',
    'settings.models.provider.ollama.apiKey',
  ),
  preset(
    'lmstudio',
    'local',
    'http://127.0.0.1:1234',
    'settings.models.provider.lmstudio.label',
    'settings.models.provider.lmstudio.hint',
    'settings.models.provider.lmstudio.apiKey',
  ),
  preset(
    'openai',
    'api',
    'https://api.openai.com',
    'settings.models.provider.openai.label',
    'settings.models.provider.openai.hint',
    'settings.models.provider.openai.apiKey',
  ),
  preset(
    'deepseek',
    'api',
    'https://api.deepseek.com',
    'settings.models.provider.deepseek.label',
    'settings.models.provider.deepseek.hint',
    'settings.models.provider.deepseek.apiKey',
  ),
  preset(
    'siliconflow',
    'api',
    'https://api.siliconflow.cn',
    'settings.models.provider.siliconflow.label',
    'settings.models.provider.siliconflow.hint',
    'settings.models.provider.siliconflow.apiKey',
  ),
  preset(
    'moonshot',
    'api',
    'https://api.moonshot.cn',
    'settings.models.provider.moonshot.label',
    'settings.models.provider.moonshot.hint',
    'settings.models.provider.moonshot.apiKey',
  ),
  preset(
    'openrouter',
    'api',
    'https://openrouter.ai/api/v1',
    'settings.models.provider.openrouter.label',
    'settings.models.provider.openrouter.hint',
    'settings.models.provider.openrouter.apiKey',
  ),
  preset(
    'custom',
    'custom',
    '',
    'settings.models.provider.custom.label',
    'settings.models.provider.custom.hint',
    'settings.models.provider.custom.apiKey',
  ),
];

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

export function detectModelProvider(url: string): ModelProviderPreset {
  const normalized = normalizeBaseUrl(url).toLowerCase();
  const matched = MODEL_PROVIDERS.find(
    (provider) =>
      provider.baseUrl !== '' && normalizeBaseUrl(provider.baseUrl).toLowerCase() === normalized,
  );
  if (matched) return matched;
  const omlx = MODEL_PROVIDERS.find((provider) => provider.id === 'omlx')!;
  const custom = MODEL_PROVIDERS.find((provider) => provider.id === 'custom')!;
  if (normalized === '' || /localhost|127\.0\.0\.1|\[::1\]/.test(normalized)) {
    return { ...custom, hint: omlx.hint, hintKey: omlx.hintKey };
  }
  return custom;
}

/** 自动挑选默认对话模型：跳过向量/重排/语音/图像模型，优先对话主力模型。 */
export function pickDefaultModel(models: readonly string[]): string {
  const chatLike = models.filter(
    (model) => !/(embed|rerank|whisper|tts|speech|audio|image)/i.test(model),
  );
  const candidates = chatLike.length > 0 ? chatLike : models;
  return candidates.find((model) => /(对话|chat|主力)/i.test(model)) ?? candidates[0] ?? '';
}
