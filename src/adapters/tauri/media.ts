/**
 * 媒体 Tauri 出口（ADR 0046）：图像生成 / 语音 / 图片下载都经 Rust 命令发出，
 * 地址与 Key 由 Rust 按已保存配置读取；取消转成 `http_cancel` 并立即本地拒绝。
 */
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type {
  ImageBinaryResponse,
  ImageHttpResponse,
  ImageTransport,
  SpeechTransport,
  SttTransport,
} from '@ports';
import { decodeBase64, encodeBase64 } from '../media-encode';

type MediaInvoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

interface RawTextResponse {
  status?: unknown;
  contentType?: unknown;
  body?: unknown;
}

interface RawBinaryResponse {
  status?: unknown;
  contentType?: unknown;
  body_base64?: unknown;
}

export interface TauriMediaTransportOptions {
  invoke?: MediaInvoke;
  createRequestId?: () => string;
}

function defaultRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `media-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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

function cancelRequest(invoke: MediaInvoke, requestId: string): void {
  void Promise.resolve(invoke('http_cancel', { requestId })).catch(() => undefined);
}

async function invokeWithAbort<T>(
  invoke: MediaInvoke,
  command: string,
  args: Record<string, unknown>,
  requestId: string,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) throw abortedError();
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const cleanup = (): void => signal?.removeEventListener('abort', onAbort);
    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      cancelRequest(invoke, requestId);
      cleanup();
      reject(abortedError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    Promise.resolve(invoke(command, { ...args, requestId })).then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value as T);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(toError(error));
      },
    );
  });
}

function asText(payload: unknown): ImageHttpResponse {
  const raw = (payload && typeof payload === 'object' ? payload : {}) as RawTextResponse;
  return {
    status: typeof raw.status === 'number' ? raw.status : 0,
    contentType: typeof raw.contentType === 'string' ? raw.contentType : '',
    text: typeof raw.body === 'string' ? raw.body : '',
  };
}

function asBinary(payload: unknown): ImageBinaryResponse {
  const raw = (payload && typeof payload === 'object' ? payload : {}) as RawBinaryResponse;
  const encoded = typeof raw.body_base64 === 'string' ? raw.body_base64 : '';
  let bytes: Uint8Array;
  try {
    bytes = decodeBase64(encoded);
  } catch {
    bytes = new Uint8Array();
  }
  return {
    status: typeof raw.status === 'number' ? raw.status : 0,
    contentType: typeof raw.contentType === 'string' ? raw.contentType : '',
    bytes,
  };
}

export function createTauriImageTransport(
  options: TauriMediaTransportOptions = {},
): ImageTransport {
  const invoke: MediaInvoke = options.invoke ?? (tauriInvoke as unknown as MediaInvoke);
  const createRequestId = options.createRequestId ?? defaultRequestId;
  return {
    async models(signal) {
      const requestId = createRequestId();
      return asText(await invokeWithAbort(invoke, 'image_models', {}, requestId, signal));
    },
    async generate(body, signal) {
      const requestId = createRequestId();
      return asText(await invokeWithAbort(invoke, 'image_generate', { body }, requestId, signal));
    },
    async fetchImage(url, signal) {
      const requestId = createRequestId();
      return asBinary(await invokeWithAbort(invoke, 'image_fetch', { url }, requestId, signal));
    },
  };
}

export function createTauriSpeechTransport(
  options: TauriMediaTransportOptions = {},
): SpeechTransport {
  const invoke: MediaInvoke = options.invoke ?? (tauriInvoke as unknown as MediaInvoke);
  const createRequestId = options.createRequestId ?? defaultRequestId;
  return {
    async models(signal) {
      const requestId = createRequestId();
      return asText(await invokeWithAbort(invoke, 'tts_models', {}, requestId, signal));
    },
    async speech(body, signal) {
      const requestId = createRequestId();
      return asBinary(await invokeWithAbort(invoke, 'tts_speech', { body }, requestId, signal));
    },
  };
}

export function createTauriSttTransport(options: TauriMediaTransportOptions = {}): SttTransport {
  const invoke: MediaInvoke = options.invoke ?? (tauriInvoke as unknown as MediaInvoke);
  const createRequestId = options.createRequestId ?? defaultRequestId;
  return {
    async models(signal) {
      const requestId = createRequestId();
      return asText(await invokeWithAbort(invoke, 'stt_models', {}, requestId, signal));
    },
    async transcribe(request, signal) {
      const requestId = createRequestId();
      const payload = await invokeWithAbort(
        invoke,
        'stt_transcribe',
        {
          model: request.model,
          filename: request.filename,
          mediaType: request.mediaType,
          audioBase64: encodeBase64(request.audio),
        },
        requestId,
        signal,
      );
      return asText(payload);
    },
  };
}
