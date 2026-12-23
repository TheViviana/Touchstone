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

test('search 发送 topn（与 Prompt 6.4、脚本同字段）并解析命中', async () => {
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
  expect(body).toEqual({ query: '问题', topn: 3 });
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

/** 按 `chunkSize` 字节切分 SSE，模拟真实网络分片（帧边界会落在任意位置）。 */
function sseResponse(frames: unknown[], chunkSize = 7): Response {
  const text = frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('');
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let index = 0; index < text.length; index += chunkSize) {
        controller.enqueue(encoder.encode(text.slice(index, index + chunkSize)));
      }
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/event-stream; charset=utf-8' },
  });
}

/** CRLF 换行 + 按字节切分：`\r` 与 `\n` 会被拆到不同分片，覆盖真实桥的换行风格。 */
function sseResponseCrlf(frames: unknown[], chunkSize: number): Response {
  const text = frames.map((frame) => `data: ${JSON.stringify(frame)}\r\n\r\n`).join('');
  const bytes = new TextEncoder().encode(text);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let index = 0; index < bytes.length; index += chunkSize) {
        controller.enqueue(bytes.slice(index, index + chunkSize));
      }
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/event-stream; charset=utf-8' },
  });
}

test('CRLF 帧在任意字节位置被拆开时仍逐帧解析，不延迟也不漏帧', async () => {
  const frames = [
    { type: 'delta', text: '甲' },
    { type: 'delta', text: '乙' },
    { type: 'done', answer: '甲乙', trace_id: 'trace-crlf', citations: [] },
  ];

  for (let chunkSize = 1; chunkSize <= 9; chunkSize += 1) {
    const rag = createRag2Adapter({
      baseUrl: 'http://127.0.0.1:1',
      fetch: async () => sseResponseCrlf(frames, chunkSize),
    });
    const deltas: string[] = [];
    const answer = await rag.streamAsk('问题', { onDelta: (text) => deltas.push(text) });

    expect(deltas).toEqual(['甲', '乙']);
    expect(answer.answer).toBe('甲乙');
    expect(answer.trace_id).toBe('trace-crlf');
  }
});

test('ask 显式关闭流式，避免桥默认返回 SSE', async () => {
  const fetch = vi.fn(async (_input: string, init?: RequestInit) => {
    void init;
    return jsonResponse({ answer: '固定回答', citations: [] });
  });
  const rag = createRag2Adapter({ baseUrl: 'http://127.0.0.1:1', fetch });
  await rag.ask('问题');

  const body = JSON.parse(fetch.mock.calls[0]?.[1]?.body as string);
  expect(body).toEqual({ query: '问题', stream: false });
});

test('streamAsk 逐段回调 delta，并用 done 补齐答案、追踪号与引用', async () => {
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () =>
      sseResponse([
        { type: 'sources', sources: [{ doc: 'kb-demo', chunk_id: 'c1' }], trace_id: 'trace-1' },
        { type: 'delta', text: '每周' },
        { type: 'delta', text: '全量备份。' },
        {
          type: 'done',
          answer: '每周全量备份。',
          trace_id: 'trace-1',
          citations: [{ doc: 'kb-demo', chunk_id: 'c1', section: '## 频率', rr_score: 0.8 }],
        },
      ]),
  });

  const deltas: string[] = [];
  const answer = await rag.streamAsk('备份怎么做', { onDelta: (text) => deltas.push(text) });

  expect(deltas).toEqual(['每周', '全量备份。']);
  expect(answer).toMatchObject({
    answer: '每周全量备份。',
    trace_id: 'trace-1',
    citations: [{ doc: 'kb-demo', chunk_id: 'c1', section: '## 频率', rr_score: 0.8 }],
  });
});

test('done 没给引用时回退到 sources 事件', async () => {
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () =>
      sseResponse([
        { type: 'sources', sources: [{ doc: 'kb-demo', chunk_id: 'c2' }], trace_id: 'trace-2' },
        { type: 'delta', text: '回答' },
        { type: 'done', answer: '回答', citations: [] },
      ]),
  });

  const answer = await rag.streamAsk('问题', {});
  expect(answer.trace_id).toBe('trace-2');
  expect(answer.citations).toEqual([{ doc: 'kb-demo', chunk_id: 'c2' }]);
});

test('流式 error 事件映射为 RAG_UNAVAILABLE', async () => {
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => sseResponse([{ type: 'error', error: 'upstream 502' }]),
  });
  await expect(rag.streamAsk('问题', {})).rejects.toMatchObject({ code: 'RAG_UNAVAILABLE' });
});

test('流式空回答映射为 RAG_VERIFY_FAILED', async () => {
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => sseResponse([{ type: 'sources', sources: [] }]),
  });
  await expect(rag.streamAsk('问题', {})).rejects.toMatchObject({ code: 'RAG_VERIFY_FAILED' });
});

test('桥忽略 stream 参数返回 JSON 时回退一次性解析', async () => {
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () =>
      jsonResponse({ answer: '旧桥回答', citations: [{ doc: 'kb-demo' }], trace_id: 't' }),
  });

  const deltas: string[] = [];
  const answer = await rag.streamAsk('问题', { onDelta: (text) => deltas.push(text) });
  expect(deltas).toEqual([]);
  expect(answer).toMatchObject({ answer: '旧桥回答', trace_id: 't' });
});

test('流式请求失败与网络中断都映射为 RAG_UNAVAILABLE', async () => {
  const failing = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => jsonResponse({ detail: 'boom' }, 503),
  });
  await expect(failing.streamAsk('问题', {})).rejects.toMatchObject({ code: 'RAG_UNAVAILABLE' });

  const offline = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => {
      throw new TypeError('fetch failed');
    },
  });
  await expect(offline.streamAsk('问题', {})).rejects.toMatchObject({ code: 'RAG_UNAVAILABLE' });
});
