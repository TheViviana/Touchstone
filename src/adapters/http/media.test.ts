import { expect, test, vi } from 'vitest';
import {
  createFetchImageTransport,
  createFetchSpeechTransport,
  createFetchSttTransport,
  decodeBase64Text,
} from './media';

function response(status: number, body: BodyInit, contentType = 'application/json'): Response {
  return new Response(body, { status, headers: { 'content-type': contentType } });
}

test('图像 fetch 传输访问 /v1/models 与 /v1/images/generations，支持完整 /v1 地址', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init ? { init } : {}) });
    if (url.endsWith('/v1/models')) return response(200, '{"data":[{"id":"img-1"}]}');
    if (url.endsWith('/v1/images/generations'))
      return response(201, '{"data":[]}', 'application/json');
    return response(200, new Uint8Array([1, 2, 3]), 'image/png');
  });
  const transport = createFetchImageTransport('http://127.0.0.1:8000/', fetcher);
  expect((await transport.models()).text).toContain('img-1');
  expect((await transport.generate('{"prompt":"猫"}')).status).toBe(201);
  const fetched = await transport.fetchImage('http://127.0.0.1:8000/files/a.png');
  expect([...fetched.bytes]).toEqual([1, 2, 3]);
  expect(fetched.contentType).toBe('image/png');
  expect(calls[0]!.url).toBe('http://127.0.0.1:8000/v1/models');
  expect(calls[1]!.url).toBe('http://127.0.0.1:8000/v1/images/generations');
  expect(calls[1]!.init).toMatchObject({ method: 'POST', body: '{"prompt":"猫"}' });

  const withV1 = createFetchImageTransport('http://127.0.0.1:8000/v1', fetcher);
  await withV1.models();
  expect(calls[3]!.url).toBe('http://127.0.0.1:8000/v1/models');
});

test('语音 fetch 传输访问 /v1/audio/speech 并读取二进制', async () => {
  const calls: string[] = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    if (url.endsWith('/v1/models')) return response(200, '{"models":["tts-1"]}');
    return response(200, new Uint8Array([9, 8]), 'audio/mpeg');
  });
  const transport = createFetchSpeechTransport('http://127.0.0.1:8000', fetcher);
  expect((await transport.models()).text).toContain('tts-1');
  const audio = await transport.speech('{"input":"嗨"}');
  expect([...audio.bytes]).toEqual([9, 8]);
  expect(audio.contentType).toBe('audio/mpeg');
  expect(calls).toEqual([
    'GET http://127.0.0.1:8000/v1/models',
    'POST http://127.0.0.1:8000/v1/audio/speech',
  ]);
});

test('decodeBase64Text 解出字节，无 content-type 时返回空串', async () => {
  expect([...decodeBase64Text('aGk=')]).toEqual([104, 105]);
  const fetcher = vi.fn(async () => new Response('raw', { status: 200 }));
  const transport = createFetchImageTransport('http://x', fetcher);
  const result = await transport.models();
  expect(result.contentType).toBe('text/plain;charset=UTF-8');
});

test('语音转写 fetch 传输用 FormData 上传表单，不设置 JSON 头', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init ? { init } : {}) });
    if (url.endsWith('/v1/models')) return response(200, '{"data":[{"id":"whisper-1"}]}');
    return response(200, '{"text":"转写完成"}');
  });
  const transport = createFetchSttTransport('http://127.0.0.1:8000', fetcher);
  expect((await transport.models()).text).toContain('whisper-1');
  const result = await transport.transcribe({
    model: 'whisper-1',
    filename: 'audio.webm',
    mediaType: 'audio/webm',
    audio: new Uint8Array([1, 2, 3]),
  });
  expect(result.status).toBe(200);
  expect(result.text).toContain('转写完成');
  expect(calls[0]!.url).toBe('http://127.0.0.1:8000/v1/models');
  expect(calls[1]!.url).toBe('http://127.0.0.1:8000/v1/audio/transcriptions');
  expect(calls[1]!.init?.method).toBe('POST');
  expect(calls[1]!.init?.body).toBeInstanceOf(FormData);
  expect(
    (calls[1]!.init?.headers as Record<string, string> | undefined)?.['content-type'],
  ).toBeUndefined();
});
