/** 模型服务提供商预设：对齐 AnythingLLM 的「选择提供商 → 自动列模型」，避免手填模型名。 */
export type ProviderKind = 'local' | 'api' | 'custom';

export interface ModelProviderPreset {
  id: string;
  label: string;
  kind: ProviderKind;
  /** OpenAI 兼容 Base URL；自定义提供商留空，由用户填写。 */
  baseUrl: string;
  hint: string;
}

export const MODEL_PROVIDERS: readonly ModelProviderPreset[] = [
  {
    id: 'omlx',
    label: 'oMLX（本地，推荐）',
    kind: 'local',
    baseUrl: 'http://127.0.0.1:8000',
    hint: '本机 oMLX 服务；沿用本地凭据存储里的 API Key（示例 0000）。',
  },
  {
    id: 'ollama',
    label: 'Ollama（本地）',
    kind: 'local',
    baseUrl: 'http://127.0.0.1:11434',
    hint: 'Ollama 的 OpenAI 兼容入口；API Key 可填任意非空占位（如 ollama）。',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio（本地）',
    kind: 'local',
    baseUrl: 'http://127.0.0.1:1234',
    hint: 'LM Studio 本地服务的 OpenAI 兼容入口；API Key 可填任意非空占位。',
  },
  {
    id: 'openai',
    label: 'OpenAI API',
    kind: 'api',
    baseUrl: 'https://api.openai.com',
    hint: '官方 API，按量计费；保存后需重启应用使问答端点生效。',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek API',
    kind: 'api',
    baseUrl: 'https://api.deepseek.com',
    hint: 'DeepSeek 官方 OpenAI 兼容接口；保存后需重启应用使问答端点生效。',
  },
  {
    id: 'siliconflow',
    label: '硅基流动 API',
    kind: 'api',
    baseUrl: 'https://api.siliconflow.cn',
    hint: '硅基流动 OpenAI 兼容接口；保存后需重启应用使问答端点生效。',
  },
  {
    id: 'moonshot',
    label: 'Kimi / Moonshot API',
    kind: 'api',
    baseUrl: 'https://api.moonshot.cn',
    hint: '月之暗面 OpenAI 兼容接口；保存后需重启应用使问答端点生效。',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter API',
    kind: 'api',
    baseUrl: 'https://openrouter.ai/api/v1',
    hint: '聚合多家模型；支持带路径前缀的 Base URL。',
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容服务',
    kind: 'custom',
    baseUrl: '',
    hint: '填写任意本地/自建/企业网关的 OpenAI 兼容地址；路径前缀会原样保留。',
  },
] as const;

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
    return { ...custom, hint: omlx.hint };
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
