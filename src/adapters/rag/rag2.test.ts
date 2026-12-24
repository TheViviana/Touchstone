import { expect, test, vi } from 'vitest';
import { createRag2Adapter } from './rag2';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('health 将 RAG2 对象指纹归一化为可渲染字符串，避免知识库视图白屏', async () => {
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () =>
      jsonResponse({
        chunks: 2440,
        drift: false,
        chunks_file_fp: {
          ok: true,
          size: 29818177,
          mtime: '2026-12-20 12:20:08',
          sha256_16: '2a8b676913db2bbe',
          lines: 2440,
        },
        loaded_fp: {
          ok: true,
          sha256_16: '2a8b676913db2bbe',
          lines: 2440,
        },
        strategy: 'bm25_first+vector_fallback',
      }),
  });
  await expect(rag.health()).resolves.toMatchObject({
    chunks: 2440,
    chunks_file_fp: '2a8b676913db2bbe (2440 行)',
    loaded_fp: '2a8b676913db2bbe (2440 行)',
  });
});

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

test('search 默认 topK 为 8；verifyAnswer 仅传 answer 时补默认字段', async () => {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    void input;
    void init;
    return jsonResponse({ hits: [], verdict: 'refuse', coverage: 0 });
  });
  const rag = createRag2Adapter({ baseUrl: 'http://127.0.0.1:1', fetch });

  await rag.search('问题');
  const searchBody = JSON.parse(fetch.mock.calls[0]?.[1]?.body as string);
  expect(searchBody).toEqual({ query: '问题', topn: 8 });

  const result = await rag.verifyAnswer({ answer: 'abc' });
  const verifyBody = JSON.parse(fetch.mock.calls[1]?.[1]?.body as string);
  expect(verifyBody).toEqual({ answer: 'abc' });
  expect(result).toMatchObject({
    query: '',
    answer_len: 3,
    source_mode: '',
    hits_used: 0,
    mode: 'balanced',
    min_token_recall: null,
    sentences: [],
    coverage: 0,
    coverage_pct: 0,
    all_traceable: false,
    any_traceable: false,
    verdict: 'refuse',
    refuse: false,
    refuse_reason: '',
    refuse_suggested_answer: '',
    message: '',
  });
});

test('search 透传 expand/filters 选项，未开启时不发多余字段', async () => {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    void input;
    void init;
    return jsonResponse({ hits: [] });
  });
  const rag = createRag2Adapter({ baseUrl: 'http://127.0.0.1:1', fetch });

  await rag.search('问题', { topK: 2, expand: true, filters: false });
  await rag.search('问题', { topK: 2 });

  const first = JSON.parse(fetch.mock.calls[0]?.[1]?.body as string);
  const second = JSON.parse(fetch.mock.calls[1]?.[1]?.body as string);
  expect(first).toEqual({ query: '问题', topn: 2, expand: true, filters: false });
  expect(second).toEqual({ query: '问题', topn: 2 });
});

test('verifyAnswer 调用 /verify 并映射逐句溯源结果', async () => {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    void input;
    void init;
    return jsonResponse({
      query: 'rebase',
      answer_len: 11,
      source_mode: 'search',
      hits_used: 3,
      mode: 'strict',
      sentences: [
        {
          idx: 1,
          sentence: 'rebase 会重写历史。',
          traceable: true,
          match: 'exact',
          matched: { doc: 'kb-git', chunk_id: 'c1', rank: 1, score: 0.8 },
        },
      ],
      total_sentences: 1,
      traceable_count: 1,
      abstain_count: 0,
      skipped_boilerplate: 0,
      untraceable: [],
      coverage: 1,
      coverage_pct: 100,
      all_traceable: true,
      any_traceable: true,
      verdict: 'accept',
      refuse: false,
      refuse_reason: '',
      refuse_suggested_answer: '',
      message: '全部句子均可在命中资料原文中找到依据。',
    });
  });
  const rag = createRag2Adapter({ baseUrl: 'http://127.0.0.1:1', fetch });

  const result = await rag.verifyAnswer({
    answer: 'rebase 会重写历史。',
    query: 'rebase',
    topK: 5,
    mode: 'strict',
    minCoverage: 0.8,
  });

  const body = JSON.parse(fetch.mock.calls[0]?.[1]?.body as string);
  expect(body).toEqual({
    answer: 'rebase 会重写历史。',
    query: 'rebase',
    topn: 5,
    mode: 'strict',
    min_coverage: 0.8,
  });
  expect(result.verdict).toBe('accept');
  expect(result.coverage_pct).toBe(100);
  expect(result.sentences[0]?.matched?.doc).toBe('kb-git');
});

test('verifyAnswer 缺 verdict/coverage 时报 RAG_VERIFY_FAILED', async () => {
  const rag = createRag2Adapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => jsonResponse({ message: 'bad' }),
  });
  await expect(rag.verifyAnswer({ answer: 'x' })).rejects.toMatchObject({
    code: 'RAG_VERIFY_FAILED',
  });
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

test('ask 发送最近 6 条历史并截断超长内容，空历史不发送字段', async () => {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    void input;
    void init;
    return jsonResponse({ answer: '答', citations: [], trace_id: 't' });
  });
  const rag = createRag2Adapter({ baseUrl: 'http://127.0.0.1:1', fetch });
  const history = Array.from({ length: 8 }, (_, index) => ({
    role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
    content: ` 第${index}条 ${'长'.repeat(350)} `,
  }));

  await rag.ask('问题', { history });

  const body = JSON.parse(fetch.mock.calls[0]?.[1]?.body as string) as {
    history: { role: string; content: string }[];
  };
  expect(body.history).toHaveLength(6);
  expect(body.history[0]).toEqual({
    role: 'user',
    content: `第2条 ${'长'.repeat(350)}`.slice(0, 300),
  });
  expect(body.history[5]?.role).toBe('assistant');
});

test('streamAsk 也把历史交给桥做多轮改写，并过滤空白轮次', async () => {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    void input;
    void init;
    return sseResponse([
      { type: 'delta', text: '答' },
      { type: 'done', answer: '答', citations: [], trace_id: 't' },
    ]);
  });
  const rag = createRag2Adapter({ baseUrl: 'http://127.0.0.1:1', fetch });

  await rag.streamAsk('追问', {
    history: [
      { role: 'user', content: '第一问' },
      { role: 'assistant', content: '   ' },
      { role: 'assistant', content: '第一答' },
    ],
  });

  const body = JSON.parse(fetch.mock.calls[0]?.[1]?.body as string) as {
    stream: boolean;
    history: { role: string; content: string }[];
  };
  expect(body.stream).toBe(true);
  expect(body.history).toEqual([
    { role: 'user', content: '第一问' },
    { role: 'assistant', content: '第一答' },
  ]);
});
