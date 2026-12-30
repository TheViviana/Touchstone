import { TouchstoneError } from '@kernel';
import type { RerankPort } from '@ports';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface OpenAiRerankOptions {
  baseUrl: string;
  model: string;
  /** 可选 Bearer key：端点需要鉴权时随请求头发送（如本机 oMLX /v1/rerank）。 */
  apiKey?: string;
  fetch?: FetchLike;
  timeoutMs?: number;
}

interface RerankResponse {
  results?: Array<{ index?: unknown; relevance_score?: unknown }>;
}

function endpointOf(baseUrl: string): string {
  const base = baseUrl.replace(/\/$/, '');
  return /\/v1$/i.test(base) ? `${base}/rerank` : `${base}/v1/rerank`;
}

/**
 * OpenAI 兼容重排适配器（可选开关）：请求 `/v1/rerank`，只返回 index + 分数；
 * 任何失败都抛出，由检索服务降级到 RRF 并记录 warning（不静默改变结果集）。
 */
export function createOpenAiRerank(options: OpenAiRerankOptions): RerankPort {
  const fetcher = options.fetch ?? (globalThis.fetch as FetchLike);
  const url = endpointOf(options.baseUrl);
  const timeoutMs = options.timeoutMs ?? 15_000;

  return {
    async rerank({ query, documents, topN, signal }) {
      if (documents.length === 0) return [];
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const forwardAbort = (): void => controller.abort();
      if (signal?.aborted) {
        clearTimeout(timer);
        throw new TouchstoneError('CANCELLED', 'Rerank request cancelled');
      }
      signal?.addEventListener('abort', forwardAbort, { once: true });
      try {
        let response: Response;
        try {
          response = await fetcher(url, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
            },
            body: JSON.stringify({
              model: options.model,
              query,
              documents,
              top_n: Math.min(topN, documents.length),
            }),
            signal: controller.signal,
          });
        } catch {
          if (signal?.aborted) throw new TouchstoneError('CANCELLED', 'Rerank request cancelled');
          throw new TouchstoneError(
            'RAG_UNAVAILABLE',
            `Unable to connect to rerank endpoint: ${url}`,
          );
        }
        if (!response.ok) {
          throw new TouchstoneError(
            'RAG_UNAVAILABLE',
            `Rerank endpoint returned ${response.status}`,
          );
        }
        let payload: RerankResponse;
        try {
          payload = (await response.json()) as RerankResponse;
        } catch {
          throw new TouchstoneError('RAG_VERIFY_FAILED', 'Rerank response is not valid JSON');
        }
        if (!Array.isArray(payload.results)) {
          throw new TouchstoneError('RAG_VERIFY_FAILED', 'Rerank response is missing results');
        }
        const results: Array<{ index: number; score: number }> = [];
        for (const row of payload.results) {
          if (
            typeof row.index !== 'number' ||
            !Number.isInteger(row.index) ||
            row.index < 0 ||
            row.index >= documents.length ||
            typeof row.relevance_score !== 'number' ||
            !Number.isFinite(row.relevance_score)
          ) {
            continue;
          }
          results.push({ index: row.index, score: row.relevance_score });
        }
        return results;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', forwardAbort);
      }
    },
  };
}
