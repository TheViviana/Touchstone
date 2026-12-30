/**
 * Tauri HTTP 桥接（ADR 0028）：WebView 不再直接发出网请求，而是把适配器的
 * `fetch(input, init)` 调用映射为 Rust 的受约束域命令，再把响应还原成标准 `Response`。
 *
 * - 目标地址由 Rust 按 `config.toml` / `TOUCHSTONE_*` 重新读取，前端只传路径 / 文本 / 语言码；
 * - 非流式走 `rag_http` / `llm_http` / `translate_http`，流式走 `rag_ask_stream` / `llm_chat_stream`；
 * - 流式分片经 Tauri `Channel` 回推：JSON 控制帧（headers/done/error）+ 原始字节 ArrayBuffer；
 * - `AbortSignal` 转成 `http_cancel(requestId)`，并在本地立刻拒绝，避免等待 IPC 往返。
 */
import { Channel, invoke as tauriInvoke } from '@tauri-apps/api/core';
import type { FetchLike } from '../rag/rag2';

type BridgeInvoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;
type BridgeChannelFactory = (onMessage: (message: unknown) => void) => unknown;

export interface TauriHttpBridgeOptions {
  invoke?: BridgeInvoke;
  createChannel?: BridgeChannelFactory;
  createRequestId?: () => string;
}

interface RawResponse {
  status?: unknown;
  contentType?: unknown;
  body?: unknown;
}

interface StreamEvent {
  type?: unknown;
  status?: unknown;
  contentType?: unknown;
  message?: unknown;
}

type Route =
  | { kind: 'rag'; path: string; body?: string; stream: boolean }
  | { kind: 'llm'; body: string; stream: boolean }
  | { kind: 'llm-models' }
  | { kind: 'llm-embed'; body: string }
  | { kind: 'llm-rerank'; body: string }
  | { kind: 'translate'; provider: 'google' | 'mymemory'; text: string; targetLang: string };

const RAG_PATHS = new Set(['/health', '/docs', '/search', '/ask', '/reload', '/feedback']);
const LLM_PATH = '/v1/chat/completions';
const LLM_MODELS_PATH = '/v1/models';
const LLM_EMBED_PATH = '/v1/embeddings';
const LLM_RERANK_PATH = '/v1/rerank';
const GOOGLE_HOST = 'translate.googleapis.com';
const GOOGLE_PATH = '/translate_a/single';
const MYMEMORY_HOST = 'api.mymemory.translated.net';
const MYMEMORY_PATH = '/get';

function defaultRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isArrayBuffer(message: unknown): message is ArrayBuffer {
  return (
    message instanceof ArrayBuffer ||
    Object.prototype.toString.call(message) === '[object ArrayBuffer]'
  );
}

function abortedError(): Error {
  const error = new Error('Request cancelled');
  error.name = 'AbortError';
  return error;
}

function toError(error: unknown): Error {
  if (error instanceof Error) return error;
  if (typeof error === 'object' && error !== null) {
    const record = error as {
      code?: unknown;
      message?: unknown;
      detail?: unknown;
      retryable?: unknown;
    };
    if (typeof record.message === 'string' && record.message !== '') {
      const wrapped: Error & { detail?: string; retryable?: boolean } = new Error(record.message);
      if (typeof record.code === 'string') wrapped.name = record.code;
      if (typeof record.detail === 'string') wrapped.detail = record.detail;
      if (typeof record.retryable === 'boolean') wrapped.retryable = record.retryable;
      return wrapped;
    }
  }
  return new Error(String(error));
}

function requestBody(init: RequestInit): string | undefined {
  return typeof init.body === 'string' ? init.body : undefined;
}

/** 只在必要时解析 JSON，坏 JSON 交给 Rust 的请求体校验给出统一错误。 */
function jsonField(body: string | undefined, field: string): unknown {
  if (body === undefined) return undefined;
  try {
    const parsed = JSON.parse(body) as Record<string, unknown> | null;
    return parsed?.[field];
  } catch {
    return undefined;
  }
}

function classify(url: URL, init: RequestInit): Route {
  const { pathname } = url;
  if (url.hostname === GOOGLE_HOST && pathname === GOOGLE_PATH) {
    const text = url.searchParams.get('q');
    const targetLang = url.searchParams.get('tl');
    if (text === null || text === '' || targetLang === null || targetLang === '') {
      throw new Error('Online translation request is missing q or tl');
    }
    return { kind: 'translate', provider: 'google', text, targetLang };
  }
  if (url.hostname === MYMEMORY_HOST && pathname === MYMEMORY_PATH) {
    const text = url.searchParams.get('q');
    const targetLang = (url.searchParams.get('langpair') ?? '').split('|')[1] ?? '';
    if (text === null || text === '' || targetLang === '') {
      throw new Error('Online translation request is missing q or langpair');
    }
    return { kind: 'translate', provider: 'mymemory', text, targetLang };
  }
  if (RAG_PATHS.has(pathname)) {
    const body = requestBody(init);
    const stream = pathname === '/ask' && jsonField(body, 'stream') === true;
    return { kind: 'rag', path: pathname, ...(body !== undefined ? { body } : {}), stream };
  }
  if (pathname === LLM_MODELS_PATH || pathname.endsWith('/v1/models')) {
    if ((init.method ?? 'GET').toUpperCase() !== 'GET') {
      throw new Error('Model list only allows GET');
    }
    return { kind: 'llm-models' };
  }
  if (pathname === LLM_PATH || pathname.endsWith('/v1/chat/completions')) {
    const body = requestBody(init);
    if (body === undefined) throw new Error('Model request is missing a request body');
    return { kind: 'llm', body, stream: jsonField(body, 'stream') === true };
  }
  if (pathname === LLM_EMBED_PATH || pathname.endsWith('/v1/embeddings')) {
    const body = requestBody(init);
    if (body === undefined) throw new Error('Embedding request is missing a request body');
    return { kind: 'llm-embed', body };
  }
  if (pathname === LLM_RERANK_PATH || pathname.endsWith('/v1/rerank')) {
    const body = requestBody(init);
    if (body === undefined) throw new Error('Rerank request is missing a request body');
    return { kind: 'llm-rerank', body };
  }
  throw new Error(`External request not allowed: ${url.origin}${url.pathname}`);
}

function normalizeStatus(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 200 && value <= 599
    ? value
    : 502;
}

function toResponse(payload: RawResponse): Response {
  const status = normalizeStatus(payload.status);
  const headers: Record<string, string> = {};
  if (typeof payload.contentType === 'string' && payload.contentType !== '') {
    headers['content-type'] = payload.contentType;
  }
  const text = typeof payload.body === 'string' ? payload.body : '';
  const body = status === 204 || status === 205 || status === 304 ? null : text;
  return new Response(body, { status, headers });
}

function cancelRequest(invoke: BridgeInvoke, requestId: string): void {
  void Promise.resolve(invoke('http_cancel', { requestId })).catch(() => undefined);
}

async function invokeWithAbort<T>(
  invoke: BridgeInvoke,
  command: string,
  args: Record<string, unknown>,
  requestId: string,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    cancelRequest(invoke, requestId);
    throw abortedError();
  }
  let onAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    if (signal) {
      onAbort = () => {
        cancelRequest(invoke, requestId);
        reject(abortedError());
      };
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
  try {
    return await Promise.race([invoke(command, args) as Promise<T>, aborted]);
  } catch (error) {
    throw toError(error);
  } finally {
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
  }
}

async function requestStream(
  invoke: BridgeInvoke,
  createChannel: BridgeChannelFactory,
  command: 'rag_ask_stream' | 'llm_chat_stream',
  args: Record<string, unknown>,
  requestId: string,
  signal?: AbortSignal,
): Promise<Response> {
  if (signal?.aborted) {
    cancelRequest(invoke, requestId);
    throw abortedError();
  }
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  let settled = false;
  let finished = false;
  let resolveHeaders!: (response: Response) => void;
  let rejectHeaders!: (error: Error) => void;
  const responsePromise = new Promise<Response>((resolve, reject) => {
    resolveHeaders = resolve;
    rejectHeaders = reject;
  });

  const cleanup = (): void => {
    if (signal) signal.removeEventListener('abort', handleAbort);
  };
  const fail = (error: Error): void => {
    if (finished) return;
    finished = true;
    cleanup();
    if (!settled) {
      settled = true;
      rejectHeaders(error);
      return;
    }
    try {
      controller?.error(error);
    } catch {
      // 流已关闭：忽略重复错误
    }
  };
  const finish = (): void => {
    if (finished) return;
    finished = true;
    cleanup();
    if (!settled) {
      settled = true;
      rejectHeaders(new Error('Streaming response is missing headers'));
      return;
    }
    try {
      controller?.close();
    } catch {
      // 已关闭：忽略
    }
  };
  const handleAbort = (): void => {
    cancelRequest(invoke, requestId);
    fail(abortedError());
  };
  signal?.addEventListener('abort', handleAbort, { once: true });

  const channel = createChannel((message: unknown) => {
    if (finished) return;
    if (isArrayBuffer(message)) {
      controller?.enqueue(new Uint8Array(message));
      return;
    }
    const event = (typeof message === 'object' && message !== null ? message : {}) as StreamEvent;
    if (event.type === 'headers') {
      if (settled) return;
      const headers: Record<string, string> = {};
      if (typeof event.contentType === 'string' && event.contentType !== '') {
        headers['content-type'] = event.contentType;
      }
      const stream = new ReadableStream<Uint8Array>({
        start(next) {
          controller = next;
        },
        cancel() {
          cancelRequest(invoke, requestId);
          finished = true;
          cleanup();
        },
      });
      let response: Response;
      try {
        response = new Response(stream, {
          status: normalizeStatus(event.status),
          headers,
        });
      } catch (error) {
        fail(toError(error));
        return;
      }
      settled = true;
      resolveHeaders(response);
      return;
    }
    if (event.type === 'done') {
      finish();
      return;
    }
    if (event.type === 'error') {
      fail(
        new Error(
          typeof event.message === 'string' && event.message !== ''
            ? event.message
            : 'Streaming request failed',
        ),
      );
    }
  });

  void Promise.resolve(invoke(command, { ...args, requestId, onEvent: channel })).then(
    () => undefined,
    (error: unknown) => {
      if (!finished) fail(toError(error));
    },
  );

  return responsePromise;
}

export function createTauriHttpFetch(options: TauriHttpBridgeOptions = {}): FetchLike {
  const invoke: BridgeInvoke = options.invoke ?? (tauriInvoke as unknown as BridgeInvoke);
  const createChannel: BridgeChannelFactory =
    options.createChannel ??
    ((onMessage) => {
      const channel = new Channel<unknown>();
      channel.onmessage = onMessage;
      return channel;
    });
  const createRequestId = options.createRequestId ?? defaultRequestId;

  return async (input: string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input);
    const route = classify(url, init);
    const requestId = createRequestId();
    const signal = init.signal ?? undefined;

    if (route.kind === 'translate') {
      const payload = await invokeWithAbort<RawResponse>(
        invoke,
        'translate_http',
        { requestId, provider: route.provider, text: route.text, targetLang: route.targetLang },
        requestId,
        signal,
      );
      return toResponse(payload);
    }

    if (route.kind === 'llm-models') {
      const payload = await invokeWithAbort<RawResponse>(
        invoke,
        'llm_models',
        { requestId },
        requestId,
        signal,
      );
      return toResponse(payload);
    }

    if (route.kind === 'llm-embed' || route.kind === 'llm-rerank') {
      const command = route.kind === 'llm-embed' ? 'llm_embed' : 'llm_rerank';
      const payload = await invokeWithAbort<RawResponse>(
        invoke,
        command,
        { requestId, body: route.body },
        requestId,
        signal,
      );
      return toResponse(payload);
    }

    if (route.kind === 'llm') {
      if (route.stream) {
        return requestStream(
          invoke,
          createChannel,
          'llm_chat_stream',
          { body: route.body },
          requestId,
          signal,
        );
      }
      const payload = await invokeWithAbort<RawResponse>(
        invoke,
        'llm_http',
        { requestId, body: route.body },
        requestId,
        signal,
      );
      return toResponse(payload);
    }

    if (route.stream) {
      return requestStream(
        invoke,
        createChannel,
        'rag_ask_stream',
        { body: route.body ?? '' },
        requestId,
        signal,
      );
    }
    const args: Record<string, unknown> = { requestId, path: route.path };
    if (route.body !== undefined) args.body = route.body;
    const payload = await invokeWithAbort<RawResponse>(invoke, 'rag_http', args, requestId, signal);
    return toResponse(payload);
  };
}
