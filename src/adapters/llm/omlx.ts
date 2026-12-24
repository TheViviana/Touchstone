import { TouchstoneError } from '@kernel';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  messages: ChatMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** 外部取消：用户停止生成时必须真正 abort 底层请求。 */
  signal?: AbortSignal;
}

export interface ChatResult {
  content: string;
  model: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export interface OmlxAdapter {
  chat(options: ChatOptions): Promise<ChatResult>;
  stream(options: ChatOptions): AsyncGenerator<string>;
  /** 发布预检用的探活：发一次最小请求，只判可用与鉴权，不读生成内容。 */
  probe(): Promise<void>;
  /** 读取 oMLX `/v1/models`；用于设置页手动选择与未配置模型时的自动选择。 */
  listModels(): Promise<string[]>;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface OmlxOptions {
  baseUrl: string;
  apiKey?: string;
  fetch?: FetchLike;
  timeoutMs?: number;
  /** 配置的模型名；留空时自动从 `/v1/models` 选首个可用对话模型并缓存。 */
  model?: string;
  /** 动态地址/模型：设置里保存后立即生效，无需重启（未提供时退回静态字段）。 */
  getBaseUrl?: () => string;
  getModel?: () => string;
}

interface ModelsResponse {
  data?: Array<{ id?: unknown }>;
}

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{ message?: { content?: string }; delta?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export function createOmlxAdapter(options: OmlxOptions): OmlxAdapter {
  const fetcher = options.fetch ?? (globalThis.fetch as FetchLike);
  const currentBaseUrl = (): string =>
    (options.getBaseUrl ? options.getBaseUrl() : options.baseUrl).replace(/\/$/, '');
  const configuredModel = (): string =>
    (options.getModel ? options.getModel() : options.model)?.trim() ?? '';
  // 允许 Base URL 自带 /v1（OpenAI/DeepSeek/OpenRouter 等），避免拼出 /v1/v1。
  const paths = (): { chat: string; models: string } => {
    const hasV1 = /\/v1$/i.test(currentBaseUrl());
    return {
      chat: hasV1 ? '/chat/completions' : '/v1/chat/completions',
      models: hasV1 ? '/models' : '/v1/models',
    };
  };
  const timeoutMs = options.timeoutMs ?? 30000;

  let cachedModel = '';

  async function request(path: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const forwardAbort = (): void => controller.abort();
    signal?.addEventListener('abort', forwardAbort, { once: true });
    try {
      return await fetcher(`${currentBaseUrl()}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          ...(init.headers ?? {}),
          ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
        },
      });
    } catch (error) {
      if (signal?.aborted === true) {
        throw new TouchstoneError('LLM_STREAM_ABORTED', '请求已取消');
      }
      if (error instanceof TouchstoneError) throw error;
      // Rust 桥在未配置 Key / 本地凭据不可用时直接拒绝，错误名保留领域码（ADR 0036）。
      if (error instanceof Error && error.name === 'LLM_AUTH_FAILED') {
        throw new TouchstoneError('LLM_AUTH_FAILED', error.message || 'oMLX 鉴权失败');
      }
      throw new TouchstoneError('LLM_UNAVAILABLE', `无法连接 oMLX：${currentBaseUrl()}`);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forwardAbort);
    }
  }

  function send(body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
    return request(
      paths().chat,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
      signal,
    );
  }

  function mapHttpError(response: Response): never {
    if (response.status === 401 || response.status === 403) {
      throw new TouchstoneError('LLM_AUTH_FAILED', 'oMLX 鉴权失败');
    }
    if (response.status === 404) {
      throw new TouchstoneError(
        'LLM_UNAVAILABLE',
        'oMLX 返回 404：模型不存在或请检查服务地址；可在设置里点「获取可用模型」或留空自动选择',
      );
    }
    if (response.status === 507) {
      throw new TouchstoneError(
        'LLM_UNAVAILABLE',
        'oMLX 返回 507：模型加载失败或内存/磁盘空间不足，请检查 oMLX 日志、卸载不用的模型或重启 oMLX 后重试',
      );
    }
    throw new TouchstoneError('LLM_UNAVAILABLE', `oMLX 返回 ${response.status}`);
  }

  async function listModels(): Promise<string[]> {
    const response = await request(paths().models, { method: 'GET' });
    if (!response.ok) mapHttpError(response);
    let payload: ModelsResponse;
    try {
      payload = (await response.json()) as ModelsResponse;
    } catch {
      throw new TouchstoneError('LLM_UNAVAILABLE', 'oMLX 模型列表不是合法 JSON');
    }
    if (!Array.isArray(payload.data)) return [];
    return payload.data
      .map((item) =>
        item && typeof item === 'object' && typeof item.id === 'string' ? item.id.trim() : '',
      )
      .filter((id) => id !== '');
  }

  function defaultModelOf(models: string[]): string {
    const chatLike = models.filter(
      (model) => !/(embed|rerank|whisper|tts|speech|audio|image)/i.test(model),
    );
    const candidates = chatLike.length > 0 ? chatLike : models;
    return candidates.find((model) => /(对话|chat|主力)/i.test(model)) ?? candidates[0] ?? '';
  }

  async function resolveModel(requested?: string): Promise<string> {
    const explicit = requested?.trim();
    if (explicit) return explicit;
    const configured = configuredModel();
    if (configured !== '') return configured;
    if (cachedModel !== '') return cachedModel;
    const models = await listModels();
    const selected = defaultModelOf(models);
    if (selected === '') {
      throw new TouchstoneError('LLM_UNAVAILABLE', 'oMLX 未返回可用模型，请在设置中填写模型名称');
    }
    cachedModel = selected;
    return selected;
  }

  async function readJson(response: Response): Promise<ChatCompletionResponse> {
    try {
      return (await response.json()) as ChatCompletionResponse;
    } catch {
      throw new TouchstoneError('LLM_UNAVAILABLE', 'oMLX 响应不是合法 JSON');
    }
  }

  return {
    listModels,

    async probe() {
      // 探活只查服务与模型清单，不触发模型加载：oMLX 在加载失败/内存不足时会返回 507，
      // 旧实现发 chat 请求会把「服务在线但暂时加载不了模型」误报成整个服务不可用。
      const models = await listModels();
      const configured = configuredModel();
      if (configured !== '') {
        if (!models.includes(configured)) {
          throw new TouchstoneError(
            'LLM_UNAVAILABLE',
            `oMLX 服务在线，但模型列表中没有配置的「${configured}」；请点「获取可用模型」重新选择`,
          );
        }
        return;
      }
      if (models.length === 0) {
        throw new TouchstoneError('LLM_UNAVAILABLE', 'oMLX 未返回可用模型，请在设置中填写模型名称');
      }
    },

    async chat(chatOptions) {
      const model = await resolveModel(chatOptions.model);
      const response = await send(
        {
          model,
          messages: chatOptions.messages,
          temperature: chatOptions.temperature,
          max_tokens: chatOptions.maxTokens,
          stream: false,
        },
        chatOptions.signal,
      );
      if (!response.ok) mapHttpError(response);
      const payload = await readJson(response);
      const content = payload.choices?.[0]?.message?.content;
      if (typeof content !== 'string') {
        throw new TouchstoneError('LLM_UNAVAILABLE', 'oMLX 响应缺少 choices[0].message.content');
      }
      return {
        content,
        model: payload.model ?? model,
        usage: payload.usage,
      };
    },

    async *stream(chatOptions) {
      const model = await resolveModel(chatOptions.model);
      const response = await send(
        {
          model,
          messages: chatOptions.messages,
          temperature: chatOptions.temperature,
          max_tokens: chatOptions.maxTokens,
          stream: true,
        },
        chatOptions.signal,
      );
      if (!response.ok) mapHttpError(response);
      if (!response.body) {
        throw new TouchstoneError('LLM_UNAVAILABLE', 'oMLX 流式响应没有 body');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6).trim();
          if (data === '[DONE]') return;
          try {
            const payload = JSON.parse(data) as ChatCompletionResponse;
            const delta = payload.choices?.[0]?.delta?.content;
            if (delta) yield delta;
          } catch {
            throw new TouchstoneError('LLM_UNAVAILABLE', 'oMLX 流式分片不是合法 JSON');
          }
        }
      }
    },
  };
}
