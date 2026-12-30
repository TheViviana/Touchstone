import { expect, test } from 'vitest';
import { createTauriHttpFetch } from './http-bridge';

type Call = { command: string; args: Record<string, unknown> };

function makeInvoke(
  responder: (command: string, args: Record<string, unknown>) => unknown | Promise<unknown>,
) {
  const calls: Call[] = [];
  const invoke = async (command: string, args: Record<string, unknown> = {}) => {
    calls.push({ command, args });
    return responder(command, args);
  };
  return { calls, invoke };
}

function fakeChannelFactory() {
  let handler: ((message: unknown) => void) | null = null;
  const channel = { id: 'channel-1' };
  return {
    createChannel: (onMessage: (message: unknown) => void) => {
      handler = onMessage;
      return channel;
    },
    push: (message: unknown) => {
      handler?.(message);
    },
    channel,
  };
}

function bytes(text: string): ArrayBuffer {
  const encoded = new TextEncoder().encode(text);
  return encoded.buffer.slice(
    encoded.byteOffset,
    encoded.byteOffset + encoded.byteLength,
  ) as ArrayBuffer;
}

async function readAll(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let output = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    output += decoder.decode(value, { stream: true });
  }
  return output + decoder.decode();
}

test('RAG 普通请求映射为受约束命令并还原 Response', async () => {
  const { calls, invoke } = makeInvoke(() => ({
    status: 200,
    contentType: 'application/json',
    body: '{"chunks":2}',
  }));
  const fetch = createTauriHttpFetch({ invoke, createRequestId: () => 'req-1' });
  const response = await fetch('http://127.0.0.1:9999/health');

  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe('application/json');
  expect(await response.json()).toEqual({ chunks: 2 });
  expect(calls).toEqual([{ command: 'rag_http', args: { requestId: 'req-1', path: '/health' } }]);

  const post = await fetch('http://127.0.0.1:9999/search', {
    method: 'POST',
    body: '{"query":"hi","topn":3}',
  });
  expect(post.ok).toBe(true);
  expect(calls[1]).toEqual({
    command: 'rag_http',
    args: { requestId: 'req-1', path: '/search', body: '{"query":"hi","topn":3}' },
  });
});
test('非 2xx 状态原样还原，204 无响应体，非法状态回落 502', async () => {
  const responses = [
    { status: 503, contentType: 'text/plain', body: 'down' },
    { status: 204, contentType: '', body: '' },
    { status: 99, contentType: 'application/json', body: '{}' },
    { status: 200 },
  ];
  let index = 0;
  const { invoke } = makeInvoke(() => responses[index++]);
  const fetch = createTauriHttpFetch({ invoke, createRequestId: () => 'req' });

  const failed = await fetch('http://127.0.0.1:9999/reload', { method: 'POST' });
  expect(failed.ok).toBe(false);
  expect(failed.status).toBe(503);
  expect(await failed.text()).toBe('down');

  const empty = await fetch('http://127.0.0.1:9999/docs');
  expect(empty.status).toBe(204);
  expect(empty.body).toBeNull();

  const fallback = await fetch('http://127.0.0.1:9999/health');
  expect(fallback.status).toBe(502);

  const noBody = await fetch('http://127.0.0.1:9999/feedback', { method: 'POST' });
  expect(await noBody.text()).toBe('');
});
test('白名单之外的主机与路径直接拒绝，不触达 IPC', async () => {
  const { calls, invoke } = makeInvoke(() => ({}));
  const fetch = createTauriHttpFetch({ invoke, createRequestId: () => 'req' });

  await expect(fetch('https://evil.example.com/steal')).rejects.toThrow(
    'External request not allowed',
  );
  await expect(fetch('http://127.0.0.1:9999/admin')).rejects.toThrow(
    'External request not allowed',
  );
  expect(calls).toEqual([]);
});
test('oMLX 按 stream 字段分流普通与流式命令', async () => {
  const channel = fakeChannelFactory();
  const { calls, invoke } = makeInvoke((command) => {
    if (command === 'llm_http') {
      return { status: 200, contentType: 'application/json', body: '{"choices":[]}' };
    }
    if (command === 'llm_chat_stream') {
      channel.push({ type: 'headers', status: 200, contentType: 'text/event-stream' });
      channel.push(bytes('data: {"choices":[{"delta":{"content":"你"}}]}\n\n'));
      channel.push({ type: 'done' });
      return null;
    }
    return null;
  });
  const fetch = createTauriHttpFetch({
    invoke,
    createChannel: channel.createChannel,
    createRequestId: () => 'llm-1',
  });

  const plain = await fetch('http://127.0.0.1:8000/v1/chat/completions', {
    method: 'POST',
    body: '{"stream":false}',
  });
  expect(plain.status).toBe(200);
  expect(calls[0]).toEqual({
    command: 'llm_http',
    args: { requestId: 'llm-1', body: '{"stream":false}' },
  });

  const streamed = await fetch('http://127.0.0.1:8000/v1/chat/completions', {
    method: 'POST',
    body: '{"stream":true}',
  });
  expect(streamed.headers.get('content-type')).toBe('text/event-stream');
  expect(await readAll(streamed)).toBe('data: {"choices":[{"delta":{"content":"你"}}]}\n\n');
  expect(calls[1]?.command).toBe('llm_chat_stream');
  expect(calls[1]?.args).toMatchObject({
    requestId: 'llm-1',
    body: '{"stream":true}',
    onEvent: channel.channel,
  });
});
test('RAG /ask 且 stream:true 走 rag_ask_stream，分片按到达顺序拼接', async () => {
  const channel = fakeChannelFactory();
  const { calls, invoke } = makeInvoke((command) => {
    if (command === 'rag_ask_stream') {
      channel.push({ type: 'headers', status: 200, contentType: 'text/event-stream' });
      channel.push(bytes('data: one\n\n'));
      channel.push(bytes('data: two\n\n'));
      channel.push({ type: 'done' });
      return null;
    }
    return null;
  });
  const fetch = createTauriHttpFetch({
    invoke,
    createChannel: channel.createChannel,
    createRequestId: () => 'rag-1',
  });

  const response = await fetch('http://127.0.0.1:8010/ask', {
    method: 'POST',
    body: '{"query":"问题","stream":true}',
  });
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe('text/event-stream');
  expect(await readAll(response)).toBe('data: one\n\ndata: two\n\n');
  expect(calls[0]).toEqual({
    command: 'rag_ask_stream',
    args: {
      requestId: 'rag-1',
      body: '{"query":"问题","stream":true}',
      onEvent: channel.channel,
    },
  });
});

test('联网翻译按端点映射 provider 与参数', async () => {
  const { calls, invoke } = makeInvoke(() => ({
    status: 200,
    contentType: 'application/json',
    body: '[]',
  }));
  const fetch = createTauriHttpFetch({ invoke, createRequestId: () => 'tr-1' });

  const google = await fetch(
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=%E4%BD%A0%E5%A5%BD',
  );
  expect(google.status).toBe(200);
  expect(calls[0]).toEqual({
    command: 'translate_http',
    args: { requestId: 'tr-1', provider: 'google', text: '你好', targetLang: 'zh-CN' },
  });

  await fetch('https://api.mymemory.translated.net/get?q=hello&langpair=Autodetect%7Cen');
  expect(calls[1]).toEqual({
    command: 'translate_http',
    args: { requestId: 'tr-1', provider: 'mymemory', text: 'hello', targetLang: 'en' },
  });

  await expect(fetch('https://translate.googleapis.com/translate_a/single?tl=en')).rejects.toThrow(
    'Online translation request is missing q or tl',
  );
  await expect(
    fetch('https://api.mymemory.translated.net/get?q=hello&langpair=bad'),
  ).rejects.toThrow('Online translation request is missing q or langpair');
});

test('流式 error 事件中断读取，命令拒绝在响应头前失败', async () => {
  const channel = fakeChannelFactory();
  let mode: 'error-event' | 'reject' = 'error-event';
  const { invoke } = makeInvoke((command) => {
    if (command !== 'rag_ask_stream') return null;
    if (mode === 'reject') return Promise.reject({ code: 'HTTP_TIMEOUT', message: '请求超时' });
    channel.push({ type: 'headers', status: 200, contentType: 'text/event-stream' });
    channel.push({ type: 'error', message: '流式中断' });
    return null;
  });
  const fetch = createTauriHttpFetch({
    invoke,
    createChannel: channel.createChannel,
    createRequestId: () => 'r',
  });

  const response = await fetch('http://127.0.0.1:8010/ask', {
    method: 'POST',
    body: '{"stream":true}',
  });
  await expect(readAll(response)).rejects.toThrow('流式中断');

  mode = 'reject';
  await expect(
    fetch('http://127.0.0.1:8010/ask', { method: 'POST', body: '{"stream":true}' }),
  ).rejects.toThrow('请求超时');
});

test('流式 done 出现在 headers 之前报错，error 缺 message 用默认文案', async () => {
  const channel = fakeChannelFactory();
  let step = 0;
  const { invoke } = makeInvoke((command) => {
    if (command !== 'rag_ask_stream') return null;
    if (step === 0) {
      step += 1;
      channel.push({ type: 'done' });
      return null;
    }
    channel.push({ type: 'headers', status: 200, contentType: 'text/event-stream' });
    channel.push({ type: 'error' });
    return null;
  });
  const fetch = createTauriHttpFetch({
    invoke,
    createChannel: channel.createChannel,
    createRequestId: () => 'r',
  });

  await expect(
    fetch('http://127.0.0.1:8010/ask', { method: 'POST', body: '{"stream":true}' }),
  ).rejects.toThrow('Streaming response is missing headers');
  const response = await fetch('http://127.0.0.1:8010/ask', {
    method: 'POST',
    body: '{"stream":true}',
  });
  await expect(readAll(response)).rejects.toThrow('Streaming request failed');
});

test('AbortSignal 在普通请求上触发 http_cancel 并立即拒绝', async () => {
  const calls: Call[] = [];
  const invoke = (command: string, args: Record<string, unknown> = {}) => {
    calls.push({ command, args });
    if (command === 'rag_http') return new Promise<never>(() => undefined);
    return Promise.resolve(true);
  };
  const fetch = createTauriHttpFetch({ invoke, createRequestId: () => 'abort-1' });
  const controller = new AbortController();
  const pending = fetch('http://127.0.0.1:8010/health', { signal: controller.signal });
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(calls).toEqual([
    { command: 'rag_http', args: { requestId: 'abort-1', path: '/health' } },
    { command: 'http_cancel', args: { requestId: 'abort-1' } },
  ]);

  const already = new AbortController();
  already.abort();
  await expect(
    fetch('http://127.0.0.1:8010/health', { signal: already.signal }),
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(calls.at(-1)).toEqual({ command: 'http_cancel', args: { requestId: 'abort-1' } });
});

test('AbortSignal 在流式请求上中断读取并通知取消', async () => {
  const channel = fakeChannelFactory();
  const calls: Call[] = [];
  const invoke = (command: string, args: Record<string, unknown> = {}) => {
    calls.push({ command, args });
    if (command === 'rag_ask_stream') {
      channel.push({ type: 'headers', status: 200, contentType: 'text/event-stream' });
      return new Promise<never>(() => undefined);
    }
    return Promise.resolve(true);
  };
  const fetch = createTauriHttpFetch({
    invoke,
    createChannel: channel.createChannel,
    createRequestId: () => 'abort-2',
  });
  const controller = new AbortController();
  const response = await fetch('http://127.0.0.1:8010/ask', {
    method: 'POST',
    body: '{"stream":true}',
    signal: controller.signal,
  });
  const reader = response.body?.getReader();
  const reading = reader?.read();
  controller.abort();
  await expect(reading).rejects.toMatchObject({ name: 'AbortError' });
  expect(calls.map((call) => call.command)).toEqual(['rag_ask_stream', 'http_cancel']);
});

test('流式请求在响应头前就被 abort 时直接拒绝并通知取消', async () => {
  const channel = fakeChannelFactory();
  const calls: Call[] = [];
  const invoke = (command: string, args: Record<string, unknown> = {}) => {
    calls.push({ command, args });
    if (command === 'rag_ask_stream') return new Promise<never>(() => undefined);
    return Promise.resolve(true);
  };
  const fetch = createTauriHttpFetch({
    invoke,
    createChannel: channel.createChannel,
    createRequestId: () => 'abort-3',
  });
  const controller = new AbortController();
  const pending = fetch('http://127.0.0.1:8010/ask', {
    method: 'POST',
    body: '{"stream":true}',
    signal: controller.signal,
  });
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });

  const already = new AbortController();
  already.abort();
  await expect(
    fetch('http://127.0.0.1:8010/ask', {
      method: 'POST',
      body: '{"stream":true}',
      signal: already.signal,
    }),
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(calls.filter((call) => call.command === 'http_cancel')).toHaveLength(2);
});

test('消费者取消流时通知 Rust 取消', async () => {
  const channel = fakeChannelFactory();
  const { calls, invoke } = makeInvoke((command) => {
    if (command === 'rag_ask_stream') {
      channel.push({ type: 'headers', status: 200, contentType: 'text/event-stream' });
      return new Promise<never>(() => undefined);
    }
    return true;
  });
  const fetch = createTauriHttpFetch({
    invoke,
    createChannel: channel.createChannel,
    createRequestId: () => 'cancel-1',
  });
  const response = await fetch('http://127.0.0.1:8010/ask', {
    method: 'POST',
    body: '{"stream":true}',
  });
  await response.body?.cancel();
  expect(calls.map((call) => call.command)).toEqual(['rag_ask_stream', 'http_cancel']);
});

test('缺失请求体、坏 JSON 与无 body 的 /ask 分类', async () => {
  const { calls, invoke } = makeInvoke(() => ({
    status: 200,
    contentType: 'application/json',
    body: '{}',
  }));
  const fetch = createTauriHttpFetch({ invoke, createRequestId: () => 'bad' });

  await expect(
    fetch('http://127.0.0.1:8000/v1/chat/completions', { method: 'POST' }),
  ).rejects.toThrow('Model request is missing a request body');
  await fetch('http://127.0.0.1:8010/ask', { method: 'POST', body: 'not json' });
  expect(calls[0]?.args).toMatchObject({ path: '/ask', body: 'not json' });
  await fetch('http://127.0.0.1:8010/ask', { method: 'POST' });
  expect(calls[1]?.args).toEqual({ requestId: 'bad', path: '/ask' });
  await fetch('http://127.0.0.1:8010/search', { method: 'POST', body: 'not json' });
  expect(calls[2]?.args.body).toBe('not json');
});

test('非流式错误统一包装为 Error，默认 requestId 非空', async () => {
  let mode: 'string' | 'error' | 'empty' = 'string';
  const { calls, invoke } = makeInvoke(() => {
    if (mode === 'string') return Promise.reject('boom');
    if (mode === 'error') return Promise.reject(new Error('原始错误'));
    return Promise.reject({});
  });
  const fetch = createTauriHttpFetch({ invoke });
  await expect(fetch('http://127.0.0.1:8010/health')).rejects.toThrow('boom');
  const requestId = calls[0]?.args.requestId;
  expect(typeof requestId).toBe('string');
  expect((requestId as string).length).toBeGreaterThan(0);

  mode = 'error';
  await expect(fetch('http://127.0.0.1:8010/health')).rejects.toThrow('原始错误');
  mode = 'empty';
  await expect(fetch('http://127.0.0.1:8010/health')).rejects.toThrow('[object Object]');
});

test('流式重复 headers、done 后的迟到消息都被忽略，done 后不泄流', async () => {
  const channel = fakeChannelFactory();
  const { invoke } = makeInvoke((command) => {
    if (command !== 'rag_ask_stream') return null;
    channel.push('not-an-object');
    channel.push({ type: 'headers', status: 200 });
    channel.push({ type: 'headers', status: 500, contentType: 'text/plain' });
    channel.push(bytes('data: ok\n\n'));
    channel.push({ type: 'done' });
    channel.push({ type: 'done' });
    channel.push({ type: 'error', message: '迟到错误' });
    channel.push(bytes('late'));
    return Promise.reject({ code: 'LATE', message: '迟到拒绝' });
  });
  const fetch = createTauriHttpFetch({
    invoke,
    createChannel: channel.createChannel,
    createRequestId: () => 'late',
  });
  const response = await fetch('http://127.0.0.1:8010/ask', {
    method: 'POST',
    body: '{"stream":true}',
  });
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBeNull();
  expect(await readAll(response)).toBe('data: ok\n\n');
});

test('Rust 结构化错误透传 detail 与 retryable，非法字段忽略', async () => {
  const makeFetch = (payload: unknown) =>
    createTauriHttpFetch({
      invoke: (command: string) =>
        command === 'rag_http' ? Promise.reject(payload) : Promise.resolve(null),
    });
  await expect(
    makeFetch({
      code: 'DB_BUSY',
      message: '数据库忙',
      detail: 'database is locked',
      retryable: true,
    })('http://127.0.0.1:8010/health'),
  ).rejects.toMatchObject({
    name: 'DB_BUSY',
    message: '数据库忙',
    detail: 'database is locked',
    retryable: true,
  });
  await expect(
    makeFetch({ code: 'INTERNAL', message: '内部', detail: 1, retryable: 'yes' })(
      'http://127.0.0.1:8010/health',
    ),
  ).rejects.toMatchObject({ name: 'INTERNAL', message: '内部' });
});

test('流式非法响应头导致构造 Response 失败时拒绝 fetch', async () => {
  const channel = fakeChannelFactory();
  const { invoke } = makeInvoke((command) => {
    if (command === 'rag_ask_stream') {
      channel.push({ type: 'headers', status: 200, contentType: 'bad\nvalue' });
      return null;
    }
    return null;
  });
  const fetch = createTauriHttpFetch({
    invoke,
    createChannel: channel.createChannel,
    createRequestId: () => 'bad-header',
  });
  await expect(
    fetch('http://127.0.0.1:8010/ask', { method: 'POST', body: '{"stream":true}' }),
  ).rejects.toThrow();
});

test('http_cancel 失败不阻塞本地取消', async () => {
  const calls: Call[] = [];
  const invoke = (command: string, args: Record<string, unknown> = {}) => {
    calls.push({ command, args });
    if (command === 'rag_http') return new Promise<never>(() => undefined);
    return Promise.reject(new Error('cancel failed'));
  };
  const fetch = createTauriHttpFetch({ invoke, createRequestId: () => 'cancel-fail' });
  const controller = new AbortController();
  const pending = fetch('http://127.0.0.1:8010/health', { signal: controller.signal });
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  await Promise.resolve();
  expect(calls.map((call) => call.command)).toEqual(['rag_http', 'http_cancel']);
});

test('未注入 createChannel 时用 @tauri-apps/api 的真实 Channel 工厂', async () => {
  const internals = window as unknown as { __TAURI_INTERNALS__?: Record<string, unknown> };
  const previous = internals.__TAURI_INTERNALS__;
  internals.__TAURI_INTERNALS__ = {
    transformCallback: () => 1,
    unregisterCallback: () => undefined,
  };
  try {
    const { invoke } = makeInvoke((command, args) => {
      if (command === 'rag_ask_stream') {
        const channel = args.onEvent as { onmessage?: ((message: unknown) => void) | null };
        channel.onmessage?.({ type: 'headers', status: 200, contentType: 'text/event-stream' });
        channel.onmessage?.({ type: 'done' });
        return null;
      }
      return null;
    });
    const fetch = createTauriHttpFetch({ invoke, createRequestId: () => 'real-channel' });
    const response = await fetch('http://127.0.0.1:8010/ask', {
      method: 'POST',
      body: '{"stream":true}',
    });
    expect(response.status).toBe(200);
    expect(await readAll(response)).toBe('');
  } finally {
    if (previous === undefined) delete internals.__TAURI_INTERNALS__;
    else internals.__TAURI_INTERNALS__ = previous;
  }
});

test('oMLX 模型列表映射为 llm_models GET 命令并拒绝非 GET', async () => {
  const { calls, invoke } = makeInvoke(() => ({
    status: 200,
    contentType: 'application/json',
    body: '{"data":[{"id":"m1"}]}',
  }));
  const fetch = createTauriHttpFetch({ invoke, createRequestId: () => 'req-models' });
  const response = await fetch('http://127.0.0.1:9999/v1/models');
  expect(await response.json()).toEqual({ data: [{ id: 'm1' }] });
  expect(calls).toEqual([{ command: 'llm_models', args: { requestId: 'req-models' } }]);

  await expect(
    fetch('http://127.0.0.1:9999/v1/models', { method: 'POST', body: '{}' }),
  ).rejects.toThrow('Model list only allows GET');
});

test('嵌入与重排端点映射为 llm_embed / llm_rerank 并拒绝缺请求体', async () => {
  const { calls, invoke } = makeInvoke(() => ({
    status: 200,
    contentType: 'application/json',
    body: '{"data":[]}',
  }));
  const fetch = createTauriHttpFetch({ invoke, createRequestId: () => 'req-e' });
  const embed = await fetch('http://127.0.0.1:8000/v1/embeddings', {
    method: 'POST',
    body: '{"model":"m","input":["a"]}',
  });
  expect(embed.status).toBe(200);
  const rerank = await fetch('http://127.0.0.1:8000/v1/rerank', {
    method: 'POST',
    body: '{"model":"r","query":"q","documents":["a"]}',
  });
  expect(rerank.status).toBe(200);
  expect(calls).toEqual([
    {
      command: 'llm_embed',
      args: { requestId: 'req-e', body: '{"model":"m","input":["a"]}' },
    },
    {
      command: 'llm_rerank',
      args: { requestId: 'req-e', body: '{"model":"r","query":"q","documents":["a"]}' },
    },
  ]);
  await expect(fetch('http://127.0.0.1:8000/v1/embeddings', { method: 'POST' })).rejects.toThrow(
    'Embedding request is missing a request body',
  );
  await expect(fetch('http://127.0.0.1:8000/v1/rerank', { method: 'POST' })).rejects.toThrow(
    'Rerank request is missing a request body',
  );
});
