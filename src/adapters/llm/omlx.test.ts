import { expect, test, vi } from 'vitest';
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
    fetch: async () => new Response('unauthorized', { status: 401 }),
  });
  await expect(llm.chat({ messages: [] })).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });
});

test('探活只发一次最小请求：可用即通过，401 仍是 LLM_AUTH_FAILED', async () => {
  const fetch = vi.fn(async (_input: string, init?: RequestInit) => {
    void init;
    return new Response('{}', { status: 200 });
  });
  const llm = createOmlxAdapter({ baseUrl: 'http://127.0.0.1:1', fetch });
  await expect(llm.probe()).resolves.toBeUndefined();
  const body = JSON.parse(fetch.mock.calls[0]?.[1]?.body as string);
  expect(body).toMatchObject({ max_tokens: 1, stream: false });

  const unauthorized = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => new Response('unauthorized', { status: 401 }),
  });
  await expect(unauthorized.probe()).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });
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

test('非法 JSON 映射为 LLM_UNAVAILABLE', async () => {
  const llm = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
    fetch: async () => new Response('not json', { status: 200 }),
  });
  await expect(llm.chat({ messages: [] })).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
  });
});

test('连接超时映射为 LLM_UNAVAILABLE', async () => {
  const llm = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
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

test('外部取消会中止底层请求并映射为 LLM_STREAM_ABORTED', async () => {
  const controller = new AbortController();
  const llm = createOmlxAdapter({
    baseUrl: 'http://127.0.0.1:1',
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
    fetch: async () => new Response(body, { status: 200 }),
  });
  const chunks: string[] = [];
  for await (const chunk of llm.stream({ messages: [] })) chunks.push(chunk);
  expect(chunks).toEqual(['你', '好']);
});
