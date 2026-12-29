import { expect, test, vi } from 'vitest';
import { createBm25Index } from '@kernel';
import type { RagChunk } from '@kernel';
import { createKernelKeywordIndex } from './keyword';
import { createOpenAiEmbedding } from './embedding';
import { createOpenAiRerank } from './rerank';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('嵌入适配器：/v1 前缀不重复、按 index 排序、支持多批与显式模型', async () => {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const embedding = createOpenAiEmbedding({
    baseUrl: 'http://127.0.0.1:8000/v1',
    model: 'default-model',
    batchSize: 1,
    fetch: async (url, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      calls.push({ url, body });
      const input = body.input as string[];
      const data =
        input[0] === '第一段'
          ? [{ index: 0, embedding: [1, 0] }]
          : [{ index: 0, embedding: [3, 4] }];
      if (input[0] === '无模型返回') return jsonResponse({ data });
      return jsonResponse({ model: 'served-model', data });
    },
  });
  const result = await embedding.embed({ texts: ['第一段', '第二段'], model: 'override-model' });
  expect(calls[0]!.url).toBe('http://127.0.0.1:8000/v1/embeddings');
  expect(calls).toHaveLength(2);
  expect(calls.map((call) => call.body.model)).toEqual(['override-model', 'override-model']);
  expect(result).toEqual({
    vectors: [
      [1, 0],
      [3, 4],
    ],
    model: 'served-model',
    dim: 2,
  });
  await expect(
    embedding.embed({ texts: ['无模型返回'], model: 'override-model' }),
  ).resolves.toMatchObject({ model: 'override-model' });
  await expect(embedding.embed({ texts: [] })).resolves.toEqual({
    vectors: [],
    model: 'default-model',
    dim: 0,
  });
});

test('嵌入适配器：默认 baseUrl 拼 /v1/embeddings', async () => {
  const urls: string[] = [];
  const embedding = createOpenAiEmbedding({
    baseUrl: 'http://127.0.0.1:8000/',
    model: 'm',
    fetch: async (url) => {
      urls.push(url);
      return jsonResponse({ data: [{ index: 0, embedding: [0.5] }] });
    },
  });
  await embedding.embed({ texts: ['a'] });
  expect(urls).toEqual(['http://127.0.0.1:8000/v1/embeddings']);
});

test('嵌入适配器：5xx 重试后成功，超过上限抛 RAG_UNAVAILABLE', async () => {
  let attempts = 0;
  const flaky = createOpenAiEmbedding({
    baseUrl: 'http://127.0.0.1:9000',
    model: 'm',
    retryDelayMs: 1,
    fetch: async () => {
      attempts += 1;
      return attempts < 2
        ? jsonResponse({}, 503)
        : jsonResponse({ data: [{ index: 0, embedding: [1] }] });
    },
  });
  await expect(flaky.embed({ texts: ['a'] })).resolves.toMatchObject({ dim: 1 });
  expect(attempts).toBe(2);

  const failing = createOpenAiEmbedding({
    baseUrl: 'http://127.0.0.1:9000',
    model: 'm',
    retryDelayMs: 1,
    maxRetries: 1,
    fetch: async () => {
      throw new Error('network');
    },
  });
  await expect(failing.embed({ texts: ['a'] })).rejects.toMatchObject({
    code: 'RAG_UNAVAILABLE',
    cause: 'EMBED_UNREACHABLE',
  });
});

test('嵌入适配器：鉴权失败、坏响应、条数/维度不一致均显式报错', async () => {
  const auth = createOpenAiEmbedding({
    baseUrl: 'http://x',
    model: 'm',
    fetch: async () => jsonResponse({}, 401),
  });
  await expect(auth.embed({ texts: ['a'] })).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });

  const badJson = createOpenAiEmbedding({
    baseUrl: 'http://x',
    model: 'm',
    fetch: async () => new Response('not-json', { status: 200 }),
  });
  await expect(badJson.embed({ texts: ['a'] })).rejects.toMatchObject({
    code: 'RAG_VERIFY_FAILED',
  });

  const wrongCount = createOpenAiEmbedding({
    baseUrl: 'http://x',
    model: 'm',
    fetch: async () => jsonResponse({ data: [] }),
  });
  await expect(wrongCount.embed({ texts: ['a'] })).rejects.toMatchObject({
    code: 'RAG_VERIFY_FAILED',
  });

  const missingVector = createOpenAiEmbedding({
    baseUrl: 'http://x',
    model: 'm',
    fetch: async () => jsonResponse({ data: [{ index: 0, embedding: [] }] }),
  });
  await expect(missingVector.embed({ texts: ['a'] })).rejects.toMatchObject({
    code: 'RAG_VERIFY_FAILED',
  });

  const nonNumeric = createOpenAiEmbedding({
    baseUrl: 'http://x',
    model: 'm',
    fetch: async () => jsonResponse({ data: [{ index: 0, embedding: ['x'] }] }),
  });
  await expect(nonNumeric.embed({ texts: ['a'] })).rejects.toMatchObject({
    code: 'RAG_VERIFY_FAILED',
  });

  const mixedDim = createOpenAiEmbedding({
    baseUrl: 'http://x',
    model: 'm',
    fetch: async () =>
      jsonResponse({
        data: [
          { index: 0, embedding: [1, 2] },
          { index: 1, embedding: [1] },
        ],
      }),
  });
  await expect(mixedDim.embed({ texts: ['a', 'b'] })).rejects.toMatchObject({
    code: 'RAG_VERIFY_FAILED',
  });

  const badRequest = createOpenAiEmbedding({
    baseUrl: 'http://x',
    model: 'm',
    fetch: async () => jsonResponse({}, 400),
  });
  await expect(badRequest.embed({ texts: ['a'] })).rejects.toMatchObject({
    code: 'RAG_UNAVAILABLE',
  });
});

test('嵌入适配器：已取消信号立即抛 CANCELLED', async () => {
  const embedding = createOpenAiEmbedding({
    baseUrl: 'http://x',
    model: 'm',
    fetch: async () => jsonResponse({ data: [] }),
  });
  const controller = new AbortController();
  controller.abort();
  await expect(embedding.embed({ texts: ['a'], signal: controller.signal })).rejects.toMatchObject({
    code: 'CANCELLED',
  });
});

test('重排适配器：请求 /v1/rerank 并过滤非法项，空文档直接返回空', async () => {
  const calls: string[] = [];
  const rerank = createOpenAiRerank({
    baseUrl: 'http://127.0.0.1:8000/v1',
    model: 'rr',
    fetch: async (url, init) => {
      calls.push(url);
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body.top_n).toBe(2);
      return jsonResponse({
        results: [
          { index: 1, relevance_score: 0.9 },
          { index: 99, relevance_score: 0.5 },
          { index: 0, relevance_score: 'bad' },
        ],
      });
    },
  });
  await expect(rerank.rerank({ query: 'q', documents: ['a', 'b'], topN: 5 })).resolves.toEqual([
    { index: 1, score: 0.9 },
  ]);
  expect(calls).toEqual(['http://127.0.0.1:8000/v1/rerank']);
  await expect(rerank.rerank({ query: 'q', documents: [], topN: 2 })).resolves.toEqual([]);
});

test('重排适配器：配置 apiKey 时携带 Authorization Bearer，未配置时不带该头', async () => {
  const seen: Array<Record<string, string>> = [];
  const capture = async (_url: string, init?: RequestInit) => {
    seen.push({ ...(init?.headers as Record<string, string>) });
    return jsonResponse({ results: [{ index: 0, relevance_score: 0.5 }] });
  };
  const withKey = createOpenAiRerank({
    baseUrl: 'http://127.0.0.1:8000/v1',
    model: 'rr',
    apiKey: 'rr-secret',
    fetch: capture,
  });
  await withKey.rerank({ query: 'q', documents: ['a'], topN: 1 });
  const withoutKey = createOpenAiRerank({
    baseUrl: 'http://127.0.0.1:8000/v1',
    model: 'rr',
    fetch: capture,
  });
  await withoutKey.rerank({ query: 'q', documents: ['a'], topN: 1 });
  expect(seen[0]).toEqual({
    'content-type': 'application/json',
    authorization: 'Bearer rr-secret',
  });
  expect(seen[1]).toEqual({ 'content-type': 'application/json' });
});

test('重排适配器：网络/状态/JSON/结构错误都抛错，取消抛 CANCELLED', async () => {
  const mk = (fetchImpl: () => Promise<Response>) =>
    createOpenAiRerank({ baseUrl: 'http://x', model: 'rr', fetch: fetchImpl });
  await expect(
    mk(async () => {
      throw new Error('down');
    }).rerank({ query: 'q', documents: ['a'], topN: 1 }),
  ).rejects.toMatchObject({ code: 'RAG_UNAVAILABLE' });
  await expect(
    mk(async () => jsonResponse({}, 500)).rerank({ query: 'q', documents: ['a'], topN: 1 }),
  ).rejects.toMatchObject({ code: 'RAG_UNAVAILABLE' });
  await expect(
    mk(async () => new Response('oops', { status: 200 })).rerank({
      query: 'q',
      documents: ['a'],
      topN: 1,
    }),
  ).rejects.toMatchObject({ code: 'RAG_VERIFY_FAILED' });
  await expect(
    mk(async () => jsonResponse({ wrong: [] })).rerank({ query: 'q', documents: ['a'], topN: 1 }),
  ).rejects.toMatchObject({ code: 'RAG_VERIFY_FAILED' });
  const controller = new AbortController();
  controller.abort();
  await expect(
    mk(async () => jsonResponse({ results: [] })).rerank({
      query: 'q',
      documents: ['a'],
      topN: 1,
      signal: controller.signal,
    }),
  ).rejects.toMatchObject({ code: 'CANCELLED' });
});

test('关键词索引适配器包装 kernel BM25', () => {
  const chunk: RagChunk = {
    id: 'c1',
    docId: 'd',
    noteId: null,
    title: 't',
    section: 's',
    text: '备份策略说明',
    start: 0,
    end: 6,
    ordinal: 0,
    hash: 'h',
  };
  const keyword = createKernelKeywordIndex();
  expect(keyword.search('备份', 5)).toEqual([]);
  keyword.build([chunk]);
  expect(keyword.search('备份', 5)[0]!.chunk.id).toBe('c1');
  expect(createBm25Index([chunk]).chunks).toHaveLength(1);
});

test('未传 fetch 时回落到 globalThis.fetch（浏览器预览）', async () => {
  const spy = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(jsonResponse({ data: [{ index: 0, embedding: [1] }] }));
  const embedding = createOpenAiEmbedding({ baseUrl: 'http://x', model: 'm' });
  await expect(embedding.embed({ texts: ['a'] })).resolves.toMatchObject({ dim: 1 });
  spy.mockRestore();
});

test('嵌入适配器：超时、取消、重试耗尽与多批维度不一致都给出明确错误', async () => {
  const hanging = createOpenAiEmbedding({
    baseUrl: 'http://x',
    model: 'm',
    timeoutMs: 5,
    retryDelayMs: 1,
    maxRetries: 0,
    fetch: (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  });
  await expect(hanging.embed({ texts: ['a'] })).rejects.toMatchObject({ code: 'RAG_UNAVAILABLE' });

  const controller = new AbortController();
  const cancelled = createOpenAiEmbedding({
    baseUrl: 'http://x',
    model: 'm',
    timeoutMs: 1000,
    fetch: (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  });
  const pending = cancelled.embed({ texts: ['a'], signal: controller.signal });
  controller.abort();
  await expect(pending).rejects.toMatchObject({ code: 'CANCELLED' });

  const retrying = createOpenAiEmbedding({
    baseUrl: 'http://x',
    model: 'm',
    retryDelayMs: 40,
    maxRetries: 1,
    fetch: async () => jsonResponse({}, 503),
  });
  const abortDuringRetry = new AbortController();
  const retryPending = retrying.embed({ texts: ['a'], signal: abortDuringRetry.signal });
  setTimeout(() => abortDuringRetry.abort(), 5);
  await expect(retryPending).rejects.toMatchObject({ code: 'CANCELLED' });

  let batch = 0;
  const mismatched = createOpenAiEmbedding({
    baseUrl: 'http://x',
    model: 'm',
    batchSize: 1,
    fetch: async () => {
      batch += 1;
      return jsonResponse({ data: [{ index: 0, embedding: batch === 1 ? [1, 0] : [1] }] });
    },
  });
  await expect(mismatched.embed({ texts: ['a', 'b'] })).rejects.toMatchObject({
    code: 'RAG_VERIFY_FAILED',
  });

  const nonTouchstone = createOpenAiEmbedding({
    baseUrl: 'http://x',
    model: 'm',
    maxRetries: 0,
    fetch: async () =>
      ({
        get status(): number {
          throw new Error('broken response');
        },
      }) as unknown as Response,
  });
  await expect(nonTouchstone.embed({ texts: ['a'] })).rejects.toMatchObject({
    code: 'RAG_UNAVAILABLE',
  });
});

test('重排适配器：超时与外部取消返回明确错误', async () => {
  const timedOut = createOpenAiRerank({
    baseUrl: 'http://x',
    model: 'r',
    timeoutMs: 5,
    fetch: (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  });
  await expect(timedOut.rerank({ query: 'q', documents: ['a'], topN: 1 })).rejects.toMatchObject({
    code: 'RAG_UNAVAILABLE',
  });

  const controller = new AbortController();
  const cancelled = createOpenAiRerank({
    baseUrl: 'http://x',
    model: 'r',
    timeoutMs: 1000,
    fetch: (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  });
  const pending = cancelled.rerank({
    query: 'q',
    documents: ['a'],
    topN: 1,
    signal: controller.signal,
  });
  controller.abort();
  await expect(pending).rejects.toMatchObject({ code: 'CANCELLED' });
});
