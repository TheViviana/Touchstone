import { expect, test, vi } from 'vitest';
import { createRag2Adapter } from './rag2';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('health 解析漂移字段', async () => {
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () =>
      jsonResponse({
        chunks: 2,
        drift: false,
        chunks_file_fp: 'fp1',
        loaded_fp: 'fp1',
        strategy: 'bm25_first+vector_fallback',
      }),
  });
  await expect(rag.health()).resolves.toMatchObject({ chunks: 2, drift: false });
});

test('search 发送 top_k 并解析命中', async () => {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    void input;
    void init;
    return jsonResponse({
      hits: [{ doc: 'kb-demo', chunk_id: 'c1', text: '固定文本', score: 0.9 }],
    });
  });
  const rag = createRag2Adapter({ baseUrl: 'http://127.0.0.1:1', fetch });
  await expect(rag.search('问题', { topK: 3 })).resolves.toHaveLength(1);
  const init = fetch.mock.calls[0]?.[1];
  expect(init).toBeDefined();
  const body = JSON.parse(init?.body as string);
  expect(body).toEqual({ query: '问题', top_k: 3 });
});

test('docs 与 verify 使用文档列表', async () => {
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => jsonResponse({ docs: [{ doc: 'kb-demo' }] }),
  });
  await expect(rag.docs()).resolves.toEqual(['kb-demo']);
  await expect(rag.verify('kb-demo')).resolves.toBe(true);
  await expect(rag.verify('missing')).resolves.toBe(false);
});

test('ask 返回答案与引用', async () => {
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () =>
      jsonResponse({
        answer: '固定回答',
        citations: [{ doc: 'kb-demo', chunk_id: 'c1', text: '固定文本' }],
      }),
  });
  await expect(rag.ask('问题')).resolves.toMatchObject({
    answer: '固定回答',
    citations: [{ doc: 'kb-demo' }],
  });
});

test('ask 保留可选字段，缺失时一律 undefined 且不抛错', async () => {
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () =>
      jsonResponse({
        answer: '固定回答',
        trace_id: 'trace-9',
        citations: [
          { doc: 'kb-demo', chunk_id: 'c1', section: '## 结论', rr_score: 0.7 },
          { doc: 'kb-old' },
        ],
      }),
  });

  const answer = await rag.ask('问题');
  expect(answer.trace_id).toBe('trace-9');
  expect(answer.citations[0]).toMatchObject({
    chunk_id: 'c1',
    section: '## 结论',
    rr_score: 0.7,
  });
  expect(answer.citations[1]?.chunk_id).toBeUndefined();
  expect(answer.citations[1]?.section).toBeUndefined();
  expect(answer.citations[1]?.rr_score).toBeUndefined();
});

test('reload 与 feedback 调用对应端点', async () => {
  const fetch = vi.fn(async (input: string) => {
    if (input.endsWith('/reload')) return jsonResponse({ ok: true });
    return jsonResponse({ ok: true });
  });
  const rag = createRag2Adapter({ baseUrl: 'http://127.0.0.1:1', fetch });
  await expect(rag.reload()).resolves.toEqual({ ok: true });
  await rag.feedback({ doc: 'kb-demo', helpful: true });
  expect(fetch.mock.calls.map(([input]) => input)).toEqual([
    'http://127.0.0.1:1/reload',
    'http://127.0.0.1:1/feedback',
  ]);
});

test('非 2xx 映射为 RAG_UNAVAILABLE', async () => {
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => jsonResponse({ detail: 'boom' }, 500),
  });
  await expect(rag.health()).rejects.toMatchObject({ code: 'RAG_UNAVAILABLE' });
});

test('非法 JSON 映射为 RAG_VERIFY_FAILED', async () => {
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => new Response('not json', { status: 200 }),
  });
  await expect(rag.health()).rejects.toMatchObject({ code: 'RAG_VERIFY_FAILED' });
});

test('桥超时映射为 RAG_UNAVAILABLE', async () => {
  const hangingFetch = (_input: string, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () =>
        reject(new DOMException('aborted', 'AbortError')),
      );
    });
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: hangingFetch,
    timeoutMs: 10,
  });
  await expect(rag.health()).rejects.toMatchObject({ code: 'RAG_UNAVAILABLE' });
});
