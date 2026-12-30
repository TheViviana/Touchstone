import { TouchstoneError } from '@kernel';
import type { ChatStreamEvent, ResponseFormat, ToolCall, ToolSpec } from '@ports';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  /** 助手消息携带的工具调用（原样透传给 OpenAI 兼容服务端）。 */
  tool_calls?: ToolCall[];
  /** `role: 'tool'` 时对应上一轮助手消息里的工具调用 id。 */
  tool_call_id?: string;
  name?: string;
}

export interface ChatOptions {
  messages: ChatMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** 外部取消：用户停止生成时必须真正 abort 底层请求。 */
  signal?: AbortSignal;
  /** 单次请求超时覆盖（毫秒）；缺省使用适配器配置的 timeoutMs。 */
  timeoutMs?: number;
  /** OpenAI 兼容结构化输出；服务端 400/422 时自动降级重试一次。 */
  responseFormat?: ResponseFormat;
  /** OpenAI 兼容工具声明（4a 受控工具调用）。 */
  tools?: ToolSpec[];
}

export interface ChatResult {
  content: string;
  model: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  /** 思考过程（reasoning_content / reasoning），只用于当前轮折叠展示，不落盘。 */
  reasoning?: string;
  /** 模型请求的工具调用。 */
  toolCalls?: ToolCall[];
}

export interface OmlxAdapter {
  chat(options: ChatOptions): Promise<ChatResult>;
  /** 流式事件：正文与思考过程分离；旧消费方用 `stream()` 只拿正文。 */
  streamEvents(options: ChatOptions): AsyncGenerator<ChatStreamEvent>;
  /** 兼容包装：只产出正文增量。 */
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

interface DeltaPayload {
  content?: unknown;
  reasoning_content?: unknown;
  reasoning?: unknown;
  tool_calls?: unknown;
}

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{ message?: DeltaPayload; delta?: DeltaPayload }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

function textField(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function parseToolCalls(value: unknown): ToolCall[] {
  if (!Array.isArray(value)) return [];
  const calls: ToolCall[] = [];
  value.forEach((raw, index) => {
    if (typeof raw !== 'object' || raw === null) return;
    const item = raw as { id?: unknown; function?: { name?: unknown; arguments?: unknown } };
    const name = textField(item.function?.name);
    if (name === '') return;
    calls.push({
      id: textField(item.id) || `call-${index + 1}`,
      type: 'function',
      function: { name, arguments: textField(item.function?.arguments) },
    });
  });
  return calls;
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
  // 能力缓存只在适配器实例内存里，键为 baseUrl + model，不落盘（ADR 0050）。
  const unsupportedFormats = new Set<string>();

  async function request(
    path: string,
    init: RequestInit,
    signal?: AbortSignal,
    timeoutMsOverride?: number,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMsOverride ?? timeoutMs);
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
        throw new TouchstoneError('LLM_STREAM_ABORTED', 'Request cancelled');
      }
      if (error instanceof TouchstoneError) throw error;
      // Rust 桥在未配置 Key / 本地凭据不可用时直接拒绝，错误名保留领域码（ADR 0036）。
      if (error instanceof Error && error.name === 'LLM_AUTH_FAILED') {
        throw new TouchstoneError('LLM_AUTH_FAILED', error.message || 'oMLX authentication failed');
      }
      throw new TouchstoneError(
        'LLM_UNAVAILABLE',
        `Unable to connect to oMLX: ${currentBaseUrl()}`,
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forwardAbort);
    }
  }

  function send(
    body: Record<string, unknown>,
    signal?: AbortSignal,
    timeoutMsOverride?: number,
  ): Promise<Response> {
    return request(
      paths().chat,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
      signal,
      timeoutMsOverride,
    );
  }

  function mapHttpError(response: Response): never {
    if (response.status === 401 || response.status === 403) {
      throw new TouchstoneError('LLM_AUTH_FAILED', 'oMLX authentication failed');
    }
    if (response.status === 404) {
      throw new TouchstoneError(
        'LLM_UNAVAILABLE',
        'oMLX returned 404: model not found or service URL incorrect; click "Fetch available models" in Settings or leave the model empty to auto-select',
      );
    }
    if (response.status === 507) {
      throw new TouchstoneError(
        'LLM_UNAVAILABLE',
        'oMLX returned 507: model failed to load or memory/disk space is insufficient; check oMLX logs, unload unused models, or restart oMLX and retry',
      );
    }
    throw new TouchstoneError('LLM_UNAVAILABLE', `oMLX returned ${response.status}`);
  }

  async function listModels(): Promise<string[]> {
    const response = await request(paths().models, { method: 'GET' });
    if (!response.ok) mapHttpError(response);
    let payload: { data?: Array<{ id?: unknown }> };
    try {
      payload = (await response.json()) as { data?: Array<{ id?: unknown }> };
    } catch {
      throw new TouchstoneError('LLM_UNAVAILABLE', 'oMLX model list is not valid JSON');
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
      throw new TouchstoneError(
        'LLM_UNAVAILABLE',
        'oMLX returned no available models; enter a model name in Settings',
      );
    }
    cachedModel = selected;
    return selected;
  }

  async function readJson(response: Response): Promise<ChatCompletionResponse> {
    try {
      return (await response.json()) as ChatCompletionResponse;
    } catch {
      throw new TouchstoneError('LLM_UNAVAILABLE', 'oMLX response is not valid JSON');
    }
  }

  type ChatBody = Record<string, unknown>;

  function buildBody(
    model: string,
    chatOptions: ChatOptions,
    stream: boolean,
    includeResponseFormat: boolean,
  ): ChatBody {
    return {
      model,
      messages: chatOptions.messages,
      temperature: chatOptions.temperature,
      max_tokens: chatOptions.maxTokens,
      stream,
      ...(includeResponseFormat && chatOptions.responseFormat
        ? { response_format: chatOptions.responseFormat }
        : {}),
      ...(chatOptions.tools && chatOptions.tools.length > 0 ? { tools: chatOptions.tools } : {}),
    };
  }

  /**
   * 发送请求并在服务端不认 `response_format`（HTTP 400/422）时自动降级重试一次。
   * 降级标记按 baseUrl + model 缓存在实例内存里，后续请求不再带 `response_format`。
   */
  async function sendWithFormatFallback(
    model: string,
    chatOptions: ChatOptions,
    stream: boolean,
  ): Promise<Response> {
    const key = `${currentBaseUrl()}::${model}`;
    const wantsFormat = chatOptions.responseFormat !== undefined && !unsupportedFormats.has(key);
    let response = await send(
      buildBody(model, chatOptions, stream, wantsFormat),
      chatOptions.signal,
      chatOptions.timeoutMs,
    );
    if (!response.ok && wantsFormat && (response.status === 400 || response.status === 422)) {
      await response.body?.cancel?.().catch(() => undefined);
      unsupportedFormats.add(key);
      response = await send(
        buildBody(model, chatOptions, stream, false),
        chatOptions.signal,
        chatOptions.timeoutMs,
      );
    }
    return response;
  }

  function streamEventsImpl(chatOptions: ChatOptions): AsyncGenerator<ChatStreamEvent> {
    return (async function* () {
      const model = await resolveModel(chatOptions.model);
      const response = await sendWithFormatFallback(model, chatOptions, true);
      if (!response.ok) mapHttpError(response);
      if (!response.body) {
        throw new TouchstoneError('LLM_UNAVAILABLE', 'oMLX streaming response has no body');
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
        for (const rawLine of lines) {
          const line = rawLine.replace(/\r$/, '');
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6).trim();
          if (data === '[DONE]') return;
          let payload: ChatCompletionResponse;
          try {
            payload = JSON.parse(data) as ChatCompletionResponse;
          } catch {
            throw new TouchstoneError('LLM_UNAVAILABLE', 'oMLX stream chunk is not valid JSON');
          }
          const delta = payload.choices?.[0]?.delta;
          if (!delta || typeof delta !== 'object') continue;
          // 思考字段：只认两个主流字段，未知字段忽略不抛错（ADR 0050）。
          const reasoning = textField(delta.reasoning_content) || textField(delta.reasoning);
          if (reasoning !== '') yield { type: 'reasoning', text: reasoning };
          const content = textField(delta.content);
          if (content !== '') yield { type: 'content', text: content };
        }
      }
    })();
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
            `oMLX is online, but the configured model "${configured}" is not in the model list; click "Fetch available models" to choose again`,
          );
        }
        return;
      }
      if (models.length === 0) {
        throw new TouchstoneError(
          'LLM_UNAVAILABLE',
          'oMLX returned no available models; enter a model name in Settings',
        );
      }
    },

    async chat(chatOptions) {
      const model = await resolveModel(chatOptions.model);
      const response = await sendWithFormatFallback(model, chatOptions, false);
      if (!response.ok) mapHttpError(response);
      const payload = await readJson(response);
      const message = payload.choices?.[0]?.message;
      const content = textField(message?.content);
      const reasoning = textField(message?.reasoning_content) || textField(message?.reasoning);
      const toolCalls = parseToolCalls(message?.tool_calls);
      if (message?.content === undefined && toolCalls.length === 0) {
        throw new TouchstoneError(
          'LLM_UNAVAILABLE',
          'oMLX response is missing choices[0].message.content',
        );
      }
      return {
        content,
        model: payload.model ?? model,
        usage: payload.usage,
        ...(reasoning !== '' ? { reasoning } : {}),
        ...(toolCalls.length > 0 ? { toolCalls } : {}),
      };
    },

    streamEvents: streamEventsImpl,

    async *stream(chatOptions) {
      for await (const event of streamEventsImpl(chatOptions)) {
        if (event.type === 'content') yield event.text;
      }
    },
  };
}
