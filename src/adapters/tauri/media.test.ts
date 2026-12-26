import { expect, test, vi } from 'vitest';
import {
  createTauriImageTransport,
  createTauriSpeechTransport,
  createTauriSttTransport,
} from './media';

test('图像出口通过 Rust 命令请求模型、生成与下载图片，并解析返回结构', async () => {
  const calls: Array<{ command: string; args?: Record<string, unknown> }> = [];
  const invoke = vi.fn(async (command: string, args?: Record<string, unknown>) => {
    calls.push({ command, ...(args ? { args } : {}) });
    if (command === 'image_models') {
      return { status: 200, contentType: 'application/json', body: '{"data":[]}' };
    }
    if (command === 'image_generate') {
      return { status: 200, contentType: 'application/json', body: '{"data":[]}' };
    }
    if (command === 'image_fetch') {
      return { status: 200, contentType: 'image/png', body_base64: 'aGk=' };
    }
    return null;
  });
  const transport = createTauriImageTransport({ invoke, createRequestId: () => 'req-1' });
  expect(await transport.models()).toEqual({
    status: 200,
    contentType: 'application/json',
    text: '{"data":[]}',
  });
  expect(await transport.generate('{"prompt":"猫"}')).toEqual({
    status: 200,
    contentType: 'application/json',
    text: '{"data":[]}',
  });
  const binary = await transport.fetchImage('http://x/a.png');
  expect(binary.status).toBe(200);
  expect([...binary.bytes]).toEqual([104, 105]);
  expect(calls[0]).toMatchObject({ command: 'image_models', args: { requestId: 'req-1' } });
  expect(calls[1]).toMatchObject({
    command: 'image_generate',
    args: { body: '{"prompt":"猫"}', requestId: 'req-1' },
  });
  expect(calls[2]).toMatchObject({
    command: 'image_fetch',
    args: { url: 'http://x/a.png', requestId: 'req-1' },
  });
});

test('语音出口调用 tts_models 与 tts_speech 并解析二进制', async () => {
  const invoke = vi.fn(async (command: string) => {
    if (command === 'tts_models') {
      return { status: 200, contentType: 'application/json', body: '{"data":[{"id":"tts-1"}]}' };
    }
    if (command === 'tts_speech') {
      return { status: 200, contentType: 'audio/mpeg', body_base64: 'AQID' };
    }
    return null;
  });
  const transport = createTauriSpeechTransport({ invoke, createRequestId: () => 'tts-1' });
  expect((await transport.models()).text).toContain('tts-1');
  const audio = await transport.speech('{"input":"嗨"}');
  expect([...audio.bytes]).toEqual([1, 2, 3]);
  expect(audio.contentType).toBe('audio/mpeg');
});

test('异常载荷回退为空结构，非法 base64 不抛错', async () => {
  const invoke = vi.fn(async () => ({ status: 'x', body_base64: '***', body: 42 }));
  const image = createTauriImageTransport({ invoke });
  expect(await image.models()).toEqual({ status: 0, contentType: '', text: '' });
  expect(await image.fetchImage('http://x')).toEqual({
    status: 0,
    contentType: '',
    bytes: new Uint8Array(),
  });
  const speech = createTauriSpeechTransport({ invoke });
  expect((await speech.speech('{}')).bytes).toHaveLength(0);
  const nullInvoke = createTauriImageTransport({ invoke: vi.fn(async () => null) });
  expect((await nullInvoke.generate('{}')).status).toBe(0);
});

test('取消信号中止请求并调用 http_cancel，已取消信号直接拒绝', async () => {
  let finish: (value: unknown) => void = () => undefined;
  const invoke = vi.fn((command: string) => {
    if (command === 'http_cancel') return Promise.resolve(null);
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  const transport = createTauriImageTransport({ invoke, createRequestId: () => 'cancel-1' });
  const controller = new AbortController();
  const pending = transport.generate('{}', controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(invoke).toHaveBeenCalledWith('http_cancel', { requestId: 'cancel-1' });
  finish('late');
  const aborted = new AbortController();
  aborted.abort();
  await expect(transport.models(aborted.signal)).rejects.toMatchObject({ name: 'AbortError' });
});

test('Rust 抛出的结构化错误保留 code 与 message，迟到结果被忽略', async () => {
  const invoke = vi.fn(async (command: string): Promise<unknown> => {
    if (command === 'image_models') {
      throw {
        code: 'LLM_AUTH_FAILED',
        message: '鉴权失败',
        detail: 'HTTP 401',
        retryable: false,
      };
    }
    if (command === 'tts_models') throw 'raw failure';
    return null;
  });
  const image = createTauriImageTransport({ invoke });
  await expect(image.models()).rejects.toMatchObject({
    name: 'LLM_AUTH_FAILED',
    message: '鉴权失败',
    detail: 'HTTP 401',
    retryable: false,
  });
  const nullMessage = createTauriImageTransport({
    invoke: vi.fn(async () => {
      throw { message: '' };
    }),
  });
  await expect(nullMessage.models()).rejects.toThrow('object');
  const speech = createTauriSpeechTransport({ invoke });
  await expect(speech.models()).rejects.toThrow('raw failure');
  const controller = new AbortController();
  const lateInvoke = vi.fn(async () => ({ status: 200, body: 'late' }));
  const late = createTauriImageTransport({ invoke: lateInvoke });
  const pending = late.models(controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  const errorInvoke = vi.fn(async () => {
    throw new Error('network');
  });
  const failing = createTauriImageTransport({ invoke: errorInvoke });
  await expect(failing.models()).rejects.toThrow('network');
});

test('非字符串 detail 与非布尔 retryable 被忽略', async () => {
  const image = createTauriImageTransport({
    invoke: vi.fn(async () => {
      throw {
        code: 'LLM_AUTH_FAILED',
        message: '鉴权失败',
        detail: 1,
        retryable: 'yes',
      };
    }),
  });
  await expect(image.models()).rejects.toMatchObject({
    name: 'LLM_AUTH_FAILED',
    message: '鉴权失败',
  });
});

test('语音转写出口调用 stt_models 与 stt_transcribe（音频编码为 base64）', async () => {
  const calls: Array<{ command: string; args?: Record<string, unknown> }> = [];
  const invoke = vi.fn(async (command: string, args?: Record<string, unknown>) => {
    calls.push({ command, ...(args ? { args } : {}) });
    if (command === 'stt_models') {
      return {
        status: 200,
        contentType: 'application/json',
        body: '{"data":[{"id":"whisper-1"}]}',
      };
    }
    if (command === 'stt_transcribe') {
      return { status: 200, contentType: 'application/json', body: '{"text":"你好世界"}' };
    }
    return null;
  });
  const transport = createTauriSttTransport({ invoke, createRequestId: () => 'stt-1' });
  expect((await transport.models()).text).toContain('whisper-1');
  const result = await transport.transcribe({
    model: 'whisper-1',
    filename: 'audio.webm',
    mediaType: 'audio/webm',
    audio: new Uint8Array([104, 105]),
  });
  expect(result.status).toBe(200);
  expect(result.text).toContain('你好世界');
  expect(calls[0]).toMatchObject({ command: 'stt_models', args: { requestId: 'stt-1' } });
  expect(calls[1]).toMatchObject({
    command: 'stt_transcribe',
    args: {
      model: 'whisper-1',
      filename: 'audio.webm',
      mediaType: 'audio/webm',
      audioBase64: 'aGk=',
      requestId: 'stt-1',
    },
  });
});

test('语音转写出口在取消时调用 http_cancel 并拒绝为 AbortError', async () => {
  const calls: string[] = [];
  const invoke = vi.fn((command: string) => {
    calls.push(command);
    if (command === 'http_cancel') return Promise.resolve(null);
    return new Promise(() => undefined);
  });
  const transport = createTauriSttTransport({ invoke, createRequestId: () => 'stt-cancel' });
  const controller = new AbortController();
  const pending = transport.transcribe(
    { model: 'm', filename: 'a.webm', mediaType: 'audio/webm', audio: new Uint8Array([1]) },
    controller.signal,
  );
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(calls).toEqual(['stt_transcribe', 'http_cancel']);
});
