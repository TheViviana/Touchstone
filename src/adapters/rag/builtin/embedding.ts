import { TouchstoneError } from '@kernel';
import type { EmbeddingPort, EmbeddingResult } from '@ports';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface OpenAiEmbeddingOptions {
  baseUrl: string;
  model: string;
  fetch?: FetchLike;
  timeoutMs?: number;
  maxRetries?: number;
  batchSize?: number;
  retryDelayMs?: number;
}

interface EmbeddingResponse {
  model?: string;
  data?: Array<{ index?: number; embedding?: unknown }>;
}

function endpointOf(baseUrl: string): string {
  const base = baseUrl.replace(/\/$/, '');
  return /\/v1$/i.test(base) ? `${base}/embeddings` : `${base}/v1/embeddings`;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new TouchstoneError('CANCELLED', 'Embedding request cancelled'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * OpenAI 兼容嵌入适配器：批量、超时、重试上限、取消。
 * - 401/403 → LLM_AUTH_FAILED；网络/5xx/超时 → RAG_UNAVAILABLE；
 * - 响应缺 embedding / 维度不一致 → RAG_VERIFY_FAILED；
 * - 任何失败都抛出，不返回半成品向量。
 */
export function createOpenAiEmbedding(options: OpenAiEmbeddingOptions): EmbeddingPort {
  const fetcher = options.fetch ?? (globalThis.fetch as FetchLike);
  const url = endpointOf(options.baseUrl);
  const timeoutMs = options.timeoutMs ?? 30_000;
  const maxRetries = options.maxRetries ?? 2;
  const batchSize = Math.max(1, options.batchSize ?? 16);
  const retryDelayMs = options.retryDelayMs ?? 300;

  async function requestBatch(
    texts: string[],
    model: string,
    signal?: AbortSignal,
  ): Promise<EmbeddingResult> {
    let attempt = 0;
    for (;;) {
      if (signal?.aborted) throw new TouchstoneError('CANCELLED', 'Embedding request cancelled');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const forwardAbort = (): void => controller.abort();
      signal?.addEventListener('abort', forwardAbort, { once: true });
      let retryable = false;
      try {
        let response: Response;
        try {
          response = await fetcher(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ model, input: texts }),
            signal: controller.signal,
          });
        } catch {
          if (signal?.aborted)
            throw new TouchstoneError('CANCELLED', 'Embedding request cancelled');
          throw new TouchstoneError(
            'RAG_UNAVAILABLE',
            `Unable to connect to embedding endpoint: ${url}`,
            {
              cause: 'EMBED_UNREACHABLE',
            },
          );
        }
        if (response.status === 401 || response.status === 403) {
          throw new TouchstoneError('LLM_AUTH_FAILED', 'Embedding endpoint authentication failed');
        }
        if (response.status >= 500 || response.status === 429) {
          retryable = true;
          throw new TouchstoneError(
            'RAG_UNAVAILABLE',
            `Embedding endpoint returned ${response.status}`,
          );
        }
        if (!response.ok) {
          throw new TouchstoneError(
            'RAG_UNAVAILABLE',
            `Embedding endpoint returned ${response.status}`,
          );
        }
        let payload: EmbeddingResponse;
        try {
          payload = (await response.json()) as EmbeddingResponse;
        } catch {
          throw new TouchstoneError('RAG_VERIFY_FAILED', 'Embedding response is not valid JSON');
        }
        const rows = payload.data;
        if (!Array.isArray(rows) || rows.length !== texts.length) {
          throw new TouchstoneError(
            'RAG_VERIFY_FAILED',
            'Embedding response count does not match the request',
          );
        }
        const ordered = [...rows].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
        const vectors: number[][] = [];
        let dim = 0;
        for (const row of ordered) {
          if (!Array.isArray(row.embedding) || row.embedding.length === 0) {
            throw new TouchstoneError('RAG_VERIFY_FAILED', 'Embedding response is missing vectors');
          }
          const vector = row.embedding.map((value) => Number(value));
          if (vector.some((value) => !Number.isFinite(value))) {
            throw new TouchstoneError(
              'RAG_VERIFY_FAILED',
              'Embedding vector contains non-numeric values',
            );
          }
          if (dim === 0) dim = vector.length;
          if (vector.length !== dim) {
            throw new TouchstoneError(
              'RAG_VERIFY_FAILED',
              'Embedding vector dimensions are inconsistent',
            );
          }
          vectors.push(vector);
        }
        return { vectors, model: payload.model?.trim() || model, dim };
      } catch (error) {
        if (error instanceof TouchstoneError && error.code === 'LLM_AUTH_FAILED') throw error;
        if (error instanceof TouchstoneError && error.code === 'RAG_VERIFY_FAILED') throw error;
        if (error instanceof TouchstoneError && error.code === 'CANCELLED') throw error;
        if (!retryable || attempt >= maxRetries) {
          if (error instanceof TouchstoneError) throw error;
          throw new TouchstoneError('RAG_UNAVAILABLE', 'Embedding request failed');
        }
        attempt += 1;
        await sleep(retryDelayMs * 2 ** (attempt - 1), signal);
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', forwardAbort);
      }
    }
  }

  return {
    async embed({ texts, model, signal }) {
      const requestedModel = model ?? options.model;
      if (texts.length === 0) return { vectors: [], model: requestedModel, dim: 0 };
      const vectors: number[][] = [];
      let dim = 0;
      let resolvedModel = requestedModel;
      for (let offset = 0; offset < texts.length; offset += batchSize) {
        const batch = texts.slice(offset, offset + batchSize);
        const result = await requestBatch(batch, requestedModel, signal);
        resolvedModel = result.model;
        if (dim === 0) dim = result.dim;
        if (result.dim !== dim) {
          throw new TouchstoneError(
            'RAG_VERIFY_FAILED',
            'Embedding dimensions differ across batches',
          );
        }
        vectors.push(...result.vectors);
      }
      return { vectors, model: resolvedModel, dim };
    },
  };
}
