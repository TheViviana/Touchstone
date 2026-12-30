import { expect, test, vi } from 'vitest';
import { TouchstoneError } from '@kernel';
import { createOmlxAdapter } from './omlx';

function completion(content: string): Response {
  return new Response(
    JSON.stringify({
      model: 'test',
      choices: [{ message: { content } }],
      usage: { prompt_tokens: 1, completion_tokens: 2 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

test('oMLX 401 映射为 LLM_AUTH_FAILED', async () => {
  const llm = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    apiKey: 'x',
    model: 'm1',
    fetch: async () => new Response('unauthorized', { status: 401 }),
  });
  await expect(llm.chat({ messages: [] })).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });
});

test('探活只查模型列表，不触发模型加载；模型缺失、401 与 507 都有可操作提示', async () => {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    expect(input).toContain('/v1/models');
    expect(init?.method).toBe('GET');
    return new Response('{"data":[{"id":"m1"}]}', { status: 200 });
  });
  const llm = createOmlxAdapter({ baseUrl: 'http://127.0.0.1:1', model: 'm1', fetch });
  await expect(llm.probe()).resolves.toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(1);

  const missingModel = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'gone',
    fetch: async () => new Response('{"data":[{"id":"m1"}]}', { status: 200 }),
  });
  await expect(missingModel.probe()).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: expect.stringContaining('configured model "gone" is not in the model list'),
  });

  const unauthorized = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => new Response('unauthorized', { status: 401 }),
  });
  await expect(unauthorized.probe()).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });

  const loading = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => new Response('insufficient storage', { status: 507 }),
  });
  await expect(loading.probe()).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: expect.stringContaining('oMLX returned 507'),
  });
});

test('chat 发送鉴权并解析内容', async () => {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    void input;
    void init;
    return completion('回答');
  });
  const llm = createOmlxAdapter({ baseUrl: 'http://127.0.0.1:1', apiKey: 'secret', fetch });
  await expect(
    llm.chat({ messages: [{ role: 'user', content: '你好' }], model: 'm1' }),
  ).resolves.toMatchObject({ content: '回答', model: 'test' });

  const init = fetch.mock.calls[0]?.[1];
  expect(init).toBeDefined();
  expect((init?.headers as Record<string, string>).authorization).toBe('Bearer secret');
  expect(JSON.parse(init?.body as string)).toMatchObject({ model: 'm1', stream: false });
});

test('Rust 桥拒发未配置 Key 的 LLM_AUTH_FAILED 保留错误码与提示', async () => {
  const rejected = new Error('尚未配置 oMLX API Key，请先在左下角「设置」中保存');
  rejected.name = 'LLM_AUTH_FAILED';
  const llm = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => {
      throw rejected;
    },
  });
  await expect(llm.chat({ messages: [] })).rejects.toMatchObject({
    code: 'LLM_AUTH_FAILED',
    message: '尚未配置 oMLX API Key，请先在左下角「设置」中保存',
  });
});

test('非法 JSON 映射为 LLM_UNAVAILABLE', async () => {
  const llm = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => new Response('not json', { status: 200 }),
  });
  await expect(llm.chat({ messages: [] })).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
  });
});

test('连接超时映射为 LLM_UNAVAILABLE', async () => {
  const llm = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    timeoutMs: 10,
    fetch: (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      }),
  });
  await expect(llm.chat({ messages: [] })).rejects.toMatchObject({ code: 'LLM_UNAVAILABLE' });
});

test('单次请求 timeoutMs 可覆盖适配器默认超时', async () => {
  const llm = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    timeoutMs: 10,
    fetch: async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
      return completion('长任务完成');
    },
  });
  await expect(llm.chat({ messages: [], timeoutMs: 1000 })).resolves.toMatchObject({
    content: '长任务完成',
  });
});

test('外部取消会中止底层请求并映射为 LLM_STREAM_ABORTED', async () => {
  const controller = new AbortController();
  const llm = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
        controller.abort();
      }),
  });
  await expect(llm.chat({ messages: [], signal: controller.signal })).rejects.toMatchObject({
    code: 'LLM_STREAM_ABORTED',
  });
});

test('403 映射为鉴权失败，其他非 2xx 映射为不可用', async () => {
  const forbidden = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => new Response('forbidden', { status: 403 }),
  });
  await expect(forbidden.chat({ messages: [] })).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });

  const broken = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => new Response('oops', { status: 500 }),
  });
  await expect(broken.chat({ messages: [] })).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
  });
});

test('缺少 message.content 报不可用，配置模型与响应模型正确回退', async () => {
  const missing = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => new Response('{"choices":[{}]}', { status: 200 }),
  });
  await expect(missing.chat({ messages: [] })).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
  });

  const noModel = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => new Response('{"choices":[{"message":{"content":"ok"}}]}', { status: 200 }),
  });
  await expect(noModel.chat({ messages: [] })).resolves.toMatchObject({ model: 'm1' });
});

test('stream 没有 body 报不可用，流结束但无 DONE 也能正常收尾', async () => {
  const noBody = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => new Response(null, { status: 200 }),
  });
  await expect(async () => {
    for await (const chunk of noBody.stream({ messages: [] })) void chunk;
  }).rejects.toMatchObject({ code: 'LLM_UNAVAILABLE' });

  const ended = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () =>
      new Response('data: {"choices":[{"delta":{"content":"尾"}}]}\n', { status: 200 }),
  });
  const chunks: string[] = [];
  for await (const chunk of ended.stream({ messages: [] })) chunks.push(chunk);
  expect(chunks).toEqual(['尾']);
});

test('stream 解析 SSE 增量', async () => {
  const body = [
    'data: {"choices":[{"delta":{"content":"你"}}]}',
    '',
    'data: {"choices":[{"delta":{"content":"好"}}]}',
    '',
    'data: [DONE]',
    '',
  ].join('\n');
  const llm = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => new Response(body, { status: 200 }),
  });
  const chunks: string[] = [];
  for await (const chunk of llm.stream({ messages: [] })) chunks.push(chunk);
  expect(chunks).toEqual(['你', '好']);
});

test('鉴权错误消息为空时回退默认提示，TouchstoneError 原样透传', async () => {
  const empty = new Error('');
  empty.name = 'LLM_AUTH_FAILED';
  const blank = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => {
      throw empty;
    },
  });
  await expect(blank.chat({ messages: [] })).rejects.toMatchObject({
    code: 'LLM_AUTH_FAILED',
    message: 'oMLX authentication failed',
  });

  const direct = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => {
      throw new TouchstoneError('LLM_UNAVAILABLE', '自定义错误');
    },
  });
  await expect(direct.chat({ messages: [] })).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: '自定义错误',
  });
});

test('未配置模型时从 /v1/models 自动选择对话模型并缓存，配置模型时直接使用', async () => {
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    void init;
    if (input.endsWith('/v1/models')) {
      return new Response(
        JSON.stringify({
          data: [
            { id: 'bge-m3-embed' },
            { id: '中文主力MoE-日常对话/Agent' },
            { id: 'team/vision' },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    return completion('回答');
  });
  const llm = createOmlxAdapter({ baseUrl: 'http://127.0.0.1:1', fetch });
  await expect(llm.listModels()).resolves.toEqual([
    'bge-m3-embed',
    '中文主力MoE-日常对话/Agent',
    'team/vision',
  ]);
  await expect(llm.chat({ messages: [{ role: 'user', content: 'hi' }] })).resolves.toMatchObject({
    content: '回答',
    model: 'test',
  });
  const chatCalls = fetch.mock.calls.filter(([url]) => url.endsWith('/v1/chat/completions'));
  expect(JSON.parse(chatCalls[0]?.[1]?.body as string)).toMatchObject({
    model: '中文主力MoE-日常对话/Agent',
  });
  // 第二次调用复用缓存，不再重复拉模型列表。
  const modelCallsAfterFirst = fetch.mock.calls.filter(([url]) => url.endsWith('/v1/models'));
  expect(modelCallsAfterFirst.length).toBeGreaterThan(0);
  const before = fetch.mock.calls.length;
  await llm.chat({ messages: [] });
  expect(fetch.mock.calls.slice(before).filter(([url]) => url.endsWith('/v1/models'))).toHaveLength(
    0,
  );
});

test('模型列表为空或返回 404 时给出可操作错误提示', async () => {
  const empty = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => new Response('{"data":[]}', { status: 200 }),
  });
  await expect(empty.probe()).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: 'oMLX returned no available models; enter a model name in Settings',
  });

  const missing = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'gone',
    fetch: async () => new Response('not found', { status: 404 }),
  });
  await expect(missing.chat({ messages: [] })).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message:
      'oMLX returned 404: model not found or service URL incorrect; click "Fetch available models" in Settings or leave the model empty to auto-select',
  });
});

test('stream 收到非法 JSON 分片时报不可用错误', async () => {
  const llm = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () =>
      new Response('data: {bad}\n\n', {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      }),
  });
  await expect(
    (async () => {
      for await (const chunk of llm.stream({ messages: [] })) void chunk;
    })(),
  ).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: 'oMLX stream chunk is not valid JSON',
  });
});

test('streamEvents 分离正文与两种思考字段，未知 delta 字段忽略；stream 只返回正文', async () => {
  const body = [
    'data: {"choices":[{"delta":{"reasoning_content":"先想"}}]}',
    '',
    'data: {"choices":[{"delta":{"reasoning":"再想"}}]}',
    '',
    'data: {"choices":[{"delta":{"content":"答","unknown":1}}]}',
    '',
    'data: {"choices":[{"delta":null}]}',
    '',
    'data: {"choices":[]}',
    '',
    'data: [DONE]',
    '',
  ].join('\r\n');
  const llm = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => new Response(body, { status: 200 }),
  });
  const events = [];
  for await (const event of llm.streamEvents({ messages: [] })) events.push(event);
  expect(events).toEqual([
    { type: 'reasoning', text: '先想' },
    { type: 'reasoning', text: '再想' },
    { type: 'content', text: '答' },
  ]);
  const chunks: string[] = [];
  const second = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () => new Response(body, { status: 200 }),
  });
  for await (const chunk of second.stream({ messages: [] })) chunks.push(chunk);
  expect(chunks).toEqual(['答']);
});

test('chat 解析思考字段与工具调用；仅返回工具调用时允许缺少 content', async () => {
  const llm = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () =>
      new Response(
        JSON.stringify({
          model: 'm1',
          choices: [
            {
              message: {
                content: null,
                reasoning_content: '思考中',
                tool_calls: [
                  { id: 'call_1', function: { name: 'search_notes', arguments: '{"q":"x"}' } },
                  { function: { name: 'list_published', arguments: '' } },
                  { function: { name: '' } },
                  'bad',
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
  });
  await expect(llm.chat({ messages: [] })).resolves.toMatchObject({
    content: '',
    reasoning: '思考中',
    toolCalls: [
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'search_notes', arguments: '{"q":"x"}' },
      },
      { id: 'call-2', type: 'function', function: { name: 'list_published', arguments: '' } },
    ],
  });

  const reasoningOnly = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: '正文', reasoning: '另一种思考' } }] }),
        { status: 200 },
      ),
  });
  await expect(reasoningOnly.chat({ messages: [] })).resolves.toMatchObject({
    content: '正文',
    reasoning: '另一种思考',
  });
});

test('response_format 在 400/422 时只降级重试一次，后续请求不再携带', async () => {
  const bodies: Array<Record<string, unknown>> = [];
  const fetch = vi.fn(async (_input: string, init?: RequestInit) => {
    const body = JSON.parse(init?.body as string) as Record<string, unknown>;
    bodies.push(body);
    if (body.response_format !== undefined) return new Response('bad', { status: 400 });
    return completion('结构化结果');
  });
  const llm = createOmlxAdapter({ baseUrl: 'http://127.0.0.1:1', model: 'm1', fetch });
  await expect(
    llm.chat({
      messages: [{ role: 'user', content: 'hi' }],
      responseFormat: { type: 'json_object' },
      tools: [{ type: 'function', function: { name: 'x' } }],
    }),
  ).resolves.toMatchObject({ content: '结构化结果' });
  expect(bodies).toHaveLength(2);
  expect(bodies[0]?.response_format).toEqual({ type: 'json_object' });
  expect(bodies[0]?.tools).toEqual([{ type: 'function', function: { name: 'x' } }]);
  expect(bodies[1]?.response_format).toBeUndefined();

  await llm.chat({ messages: [], responseFormat: { type: 'json_object' } });
  expect(bodies).toHaveLength(3);
  expect(bodies[2]?.response_format).toBeUndefined();

  // 422 的流式请求也会降级；降级后成功，不再重试。
  const streamBodies: Array<Record<string, unknown>> = [];
  const streamFetch = vi.fn(async (_input: string, init?: RequestInit) => {
    const body = JSON.parse(init?.body as string) as Record<string, unknown>;
    streamBodies.push(body);
    if (body.response_format !== undefined) return new Response('unprocessable', { status: 422 });
    return new Response('data: {"choices":[{"delta":{"content":"ok"}}]}\n', { status: 200 });
  });
  const streaming = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: streamFetch,
  });
  const chunks: string[] = [];
  for await (const chunk of streaming.stream({
    messages: [],
    responseFormat: { type: 'json_object' },
  })) {
    chunks.push(chunk);
  }
  expect(chunks).toEqual(['ok']);
  expect(streamBodies).toHaveLength(2);
  expect(streamBodies[1]?.response_format).toBeUndefined();
});

test('没有 response_format 时的 400 不重试；有它也只在 400/422 时降级', async () => {
  const noFormatFetch = vi.fn(async () => new Response('bad', { status: 400 }));
  const noFormat = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: noFormatFetch,
  });
  await expect(noFormat.chat({ messages: [] })).rejects.toMatchObject({ code: 'LLM_UNAVAILABLE' });
  expect(noFormatFetch).toHaveBeenCalledTimes(1);

  const serverError = vi.fn(async () => new Response('oops', { status: 500 }));
  const failing = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: serverError,
  });
  await expect(
    failing.chat({ messages: [], responseFormat: { type: 'json_object' } }),
  ).rejects.toMatchObject({ code: 'LLM_UNAVAILABLE' });
  expect(serverError).toHaveBeenCalledTimes(1);

  const okFetch = vi.fn(async (_input: string, init?: RequestInit) => {
    void init;
    return completion('ok');
  });
  const supported = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    model: 'm1',
    fetch: okFetch,
  });
  await supported.chat({ messages: [], responseFormat: { type: 'json_object' } });
  expect(JSON.parse(okFetch.mock.calls[0]?.[1]?.body as string).response_format).toEqual({
    type: 'json_object',
  });
});
