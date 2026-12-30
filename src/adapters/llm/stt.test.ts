import type { SttTransport } from '@ports';
import { expect, test, vi } from 'vitest';
import { createOpenAiSttAdapter } from './stt';

const AUDIO = new Uint8Array([1, 2, 3]);

function transport(overrides: Partial<SttTransport> = {}): SttTransport {
  return {
    models: vi.fn(async () => ({
      status: 200,
      contentType: 'application/json',
      text: JSON.stringify({
        data: [{ id: 'tts-1' }, { id: 'whisper-1' }, { id: 'gpt-4o-transcribe' }],
      }),
    })),
    transcribe: vi.fn(async () => ({
      status: 200,
      contentType: 'application/json',
      text: JSON.stringify({ text: ' 你好世界 ' }),
    })),
    ...overrides,
  };
}

test('probe 自动发现转写模型，支持指定模型与未发现提示', async () => {
  const adapter = createOpenAiSttAdapter({ transport: transport() });
  expect(await adapter.listModels()).toEqual(['tts-1', 'whisper-1', 'gpt-4o-transcribe']);
  expect(await adapter.probe()).toEqual({
    model: 'whisper-1',
    models: ['whisper-1', 'gpt-4o-transcribe'],
  });
  expect(await adapter.probe('gpt-4o-transcribe')).toMatchObject({ model: 'gpt-4o-transcribe' });
  await expect(adapter.probe('nope')).rejects.toThrow('do not include "nope"');

  const none = createOpenAiSttAdapter({
    transport: transport({
      models: vi.fn(async () => ({
        status: 200,
        contentType: '',
        text: '{"data":[{"id":"tts-1"},{"id":"llm"}]}',
      })),
    }),
  });
  await expect(none.probe()).rejects.toThrow(
    'No transcription model found in the service model list',
  );
});

test('transcribe 发送模型、文件名、媒体类型与音频，并解析 text', async () => {
  const t = transport();
  const adapter = createOpenAiSttAdapter({ transport: t });
  const result = await adapter.transcribe({
    audio: AUDIO,
    mediaType: 'audio/mp4',
    model: 'whisper-1',
  });
  expect(result).toEqual({ text: '你好世界', model: 'whisper-1' });
  expect(t.transcribe).toHaveBeenCalledWith(
    {
      model: 'whisper-1',
      filename: 'audio.mp4',
      mediaType: 'audio/mp4',
      audio: AUDIO,
    },
    undefined,
  );
});

test('transcribe 默认文件名按媒体类型推断并支持显式文件名', async () => {
  const cases: Array<[string, string]> = [
    ['audio/ogg;codecs=opus', 'audio.ogg'],
    ['audio/wav', 'audio.wav'],
    ['audio/mpeg', 'audio.mp3'],
    ['audio/webm', 'audio.webm'],
    ['', 'audio.webm'],
  ];
  for (const [mediaType, expected] of cases) {
    const t = transport();
    const adapter = createOpenAiSttAdapter({ transport: t });
    await adapter.transcribe({
      audio: AUDIO,
      model: 'whisper-1',
      ...(mediaType ? { mediaType } : {}),
    });
    expect((t.transcribe as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toMatchObject({
      filename: expected,
    });
  }
  const t = transport();
  const adapter = createOpenAiSttAdapter({ transport: t });
  await adapter.transcribe({ audio: AUDIO, model: 'whisper-1', filename: 'note.webm' });
  expect((t.transcribe as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toMatchObject({
    filename: 'note.webm',
  });
});

test('transcribe 未指定模型时自动选择转写模型', async () => {
  const t = transport();
  const adapter = createOpenAiSttAdapter({ transport: t });
  await adapter.transcribe({ audio: AUDIO });
  expect((t.transcribe as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toMatchObject({
    model: 'whisper-1',
  });
});

test('transcribe 在空录音、已取消、坏 JSON、空文本与 HTTP 错误时给出明确错误', async () => {
  const adapter = createOpenAiSttAdapter({ transport: transport() });
  await expect(adapter.transcribe({ audio: new Uint8Array() })).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  const aborted = new AbortController();
  aborted.abort();
  await expect(adapter.transcribe({ audio: AUDIO, signal: aborted.signal })).rejects.toMatchObject({
    code: 'CANCELLED',
  });

  const badJson = createOpenAiSttAdapter({
    transport: transport({
      transcribe: vi.fn(async () => ({ status: 200, contentType: '', text: 'not-json' })),
    }),
  });
  await expect(badJson.transcribe({ audio: AUDIO, model: 'whisper-1' })).rejects.toThrow(
    'not valid JSON',
  );

  const emptyText = createOpenAiSttAdapter({
    transport: transport({
      transcribe: vi.fn(async () => ({ status: 200, contentType: '', text: '{"text":"  "}' })),
    }),
  });
  await expect(emptyText.transcribe({ audio: AUDIO, model: 'whisper-1' })).rejects.toThrow(
    'Transcription is empty',
  );

  const unauthorized = createOpenAiSttAdapter({
    transport: transport({
      models: vi.fn(async () => ({ status: 401, contentType: '', text: '{}' })),
    }),
  });
  await expect(unauthorized.listModels()).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });

  const upstream = createOpenAiSttAdapter({
    transport: transport({
      transcribe: vi.fn(async () => ({
        status: 429,
        contentType: '',
        text: '{"error":"rate"}',
      })),
    }),
  });
  await expect(upstream.transcribe({ audio: AUDIO, model: 'whisper-1' })).rejects.toThrow('429');

  const network = createOpenAiSttAdapter({
    transport: transport({
      transcribe: vi.fn(async () => {
        throw new Error('超时');
      }),
    }),
  });
  await expect(network.transcribe({ audio: AUDIO, model: 'whisper-1' })).rejects.toThrow(
    'Speech transcription service request timed out',
  );
});
