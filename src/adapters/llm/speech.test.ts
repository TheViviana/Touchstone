import type { SpeechTransport } from '@ports';
import { expect, test, vi } from 'vitest';
import { createOpenAiSpeechAdapter } from './speech';

const AUDIO = new Uint8Array([1, 2, 3]);

function transport(overrides: Partial<SpeechTransport> = {}): SpeechTransport {
  return {
    models: vi.fn(async () => ({
      status: 200,
      contentType: 'application/json',
      text: JSON.stringify({
        data: [{ id: 'whisper-1' }, { id: 'tts-1' }, { id: 'kokoro-speech' }],
      }),
    })),
    speech: vi.fn(async () => ({
      status: 200,
      contentType: 'audio/mpeg',
      bytes: AUDIO,
    })),
    ...overrides,
  };
}

test('probe 自动发现语音模型，支持指定模型校验', async () => {
  const adapter = createOpenAiSpeechAdapter({ transport: transport() });
  expect(await adapter.listModels()).toEqual(['whisper-1', 'tts-1', 'kokoro-speech']);
  expect(await adapter.probe()).toEqual({
    model: 'tts-1',
    models: ['tts-1', 'kokoro-speech'],
  });
  expect(await adapter.probe('kokoro-speech')).toMatchObject({ model: 'kokoro-speech' });
  await expect(adapter.probe('nope')).rejects.toThrow('do not include "nope"');
});

test('probe 未发现语音模型时报错', async () => {
  const adapter = createOpenAiSpeechAdapter({
    transport: transport({
      models: vi.fn(async () => ({
        status: 200,
        contentType: '',
        text: '{"data":[{"id":"llm"}]}',
      })),
    }),
  });
  await expect(adapter.probe()).rejects.toThrow('No speech model found in the service model list');
});

test('synthesize 发送 model/input/voice/speed/response_format 并映射音频类型', async () => {
  const t = transport();
  const adapter = createOpenAiSpeechAdapter({ transport: t });
  const audio = await adapter.synthesize({
    text: '你好',
    voice: 'nova',
    speed: 1.5,
    format: 'wav',
  });
  expect(audio).toEqual({ bytes: AUDIO, mediaType: 'audio/mpeg', format: 'wav' });
  expect(JSON.parse((t.speech as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string)).toEqual({
    model: 'tts-1',
    input: '你好',
    voice: 'nova',
    speed: 1.5,
    response_format: 'wav',
  });
  const minimal = await adapter.synthesize({ text: '嗨', model: 'explicit' });
  expect(minimal.format).toBe('mp3');
  expect(minimal.mediaType).toBe('audio/mpeg');
});

test('synthesize 默认音色/语速、无内容响应、HTTP 错误与超时', async () => {
  const t = transport({
    speech: vi.fn(async () => ({
      status: 200,
      contentType: 'application/octet-stream',
      bytes: AUDIO,
    })),
  });
  const adapter = createOpenAiSpeechAdapter({ transport: t });
  const audio = await adapter.synthesize({ text: '嗨' });
  expect(audio.mediaType).toBe('audio/mpeg');
  expect(
    JSON.parse((t.speech as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string),
  ).toMatchObject({
    voice: 'alloy',
    speed: 1,
    response_format: 'mp3',
  });

  const empty = createOpenAiSpeechAdapter({
    transport: transport({
      speech: vi.fn(async () => ({ status: 200, contentType: '', bytes: new Uint8Array() })),
    }),
  });
  await expect(empty.synthesize({ text: '嗨' })).rejects.toThrow('returned no audio data');

  const auth = createOpenAiSpeechAdapter({
    transport: transport({
      speech: vi.fn(async () => ({ status: 401, contentType: '', bytes: new Uint8Array() })),
    }),
  });
  await expect(auth.synthesize({ text: '嗨' })).rejects.toThrow('authentication failed');

  const failing = createOpenAiSpeechAdapter({
    transport: transport({
      speech: vi.fn(async () => {
        throw new Error('socket closed');
      }),
    }),
  });
  await expect(failing.synthesize({ text: '嗨' })).rejects.toThrow('is unreachable');
});
