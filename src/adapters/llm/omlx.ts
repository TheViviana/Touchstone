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
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface OmlxOptions {
  baseUrl: string;
  apiKey?: string;
  fetch?: FetchLike;
  timeoutMs?: number;
}

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{ message?: { content?: string }; delta?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export function createOmlxAdapter(options: OmlxOptions): OmlxAdapter {
  const fetcher = options.fetch ?? (globalThis.fetch as FetchLike);
  const baseUrl = options.baseUrl.replace(/\/$/, '');
  const timeoutMs = options.timeoutMs ?? 30000;

  async function send(body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const forwardAbort = (): void => controller.abort();
    signal?.addEventListener('abort', forwardAbort, { once: true });
    try {
      return await fetcher(`${baseUrl}/v1/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
        },
        body: JSON.stringify(body),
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
      throw new TouchstoneError('LLM_UNAVAILABLE', `无法连接 oMLX：${baseUrl}`);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forwardAbort);
    }
  }

  function mapHttpError(response: Response): never {
    if (response.status === 401 || response.status === 403) {
      throw new TouchstoneError('LLM_AUTH_FAILED', 'oMLX 鉴权失败');
    }
    throw new TouchstoneError('LLM_UNAVAILABLE', `oMLX 返回 ${response.status}`);
  }

  async function readJson(response: Response): Promise<ChatCompletionResponse> {
    try {
      return (await response.json()) as ChatCompletionResponse;
    } catch {
      throw new TouchstoneError('LLM_UNAVAILABLE', 'oMLX 响应不是合法 JSON');
    }
  }

  return {
    async probe() {
      const response = await send({
        model: 'default',
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 1,
        stream: false,
      });
      if (!response.ok) mapHttpError(response);
    },

    async chat(chatOptions) {
      const response = await send(
        {
          model: chatOptions.model ?? 'default',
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
        model: payload.model ?? chatOptions.model ?? 'default',
        usage: payload.usage,
      };
    },

    async *stream(chatOptions) {
      const response = await send(
        {
          model: chatOptions.model ?? 'default',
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
