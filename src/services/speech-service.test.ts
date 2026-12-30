import type { AppConfigValues, SpeechPort } from '@ports';
import { expect, test, vi } from 'vitest';
import { createSpeechService, SPEECH_REQUEST_MAX_CHARS } from './speech-service';

const AUDIO = { bytes: new Uint8Array([1, 2]), mediaType: 'audio/mpeg', format: 'mp3' };

function port(overrides: Partial<SpeechPort> = {}): SpeechPort {
  return {
    listModels: vi.fn(async () => ['tts-1']),
    probe: vi.fn(async () => ({ model: 'tts-1', models: ['tts-1'] })),
    synthesize: vi.fn(async () => AUDIO),
    ...overrides,
  };
}

function configAccess(values: Partial<AppConfigValues> = {}, fail = false) {
  return {
    load: vi.fn(async () => {
      if (fail) throw new Error('broken');
      return {
        ttsModel: ' tts-model ',
        ttsVoice: 'nova',
        ttsSpeed: 1.25,
        ttsFormat: 'wav',
        ...values,
      } as AppConfigValues;
    }),
  };
}

test('synthesize 合并配置的模型/音色/语速/格式，并支持显式覆盖', async () => {
  const p = port();
  const service = createSpeechService({ port: p, config: configAccess() });
  const audio = await service.synthesize({ text: ' 你好 ', signal: new AbortController().signal });
  expect(audio).toEqual(AUDIO);
  expect(p.synthesize).toHaveBeenCalledWith({
    text: '你好',
    model: 'tts-model',
    voice: 'nova',
    speed: 1.25,
    format: 'wav',
    signal: expect.any(AbortSignal),
  });
  await service.synthesize({ text: '嗨', voice: 'echo', speed: 0.5, format: 'mp3' });
  expect(p.synthesize).toHaveBeenLastCalledWith(
    expect.objectContaining({ voice: 'echo', speed: 0.5, format: 'mp3' }),
  );
});

test('无配置时使用默认音色/语速/格式；非法语速与空字段回落', async () => {
  const p = port();
  const plain = createSpeechService({ port: p });
  await plain.synthesize({ text: '嗨' });
  expect(p.synthesize).toHaveBeenLastCalledWith({
    text: '嗨',
    voice: 'alloy',
    speed: 1,
    format: 'mp3',
  });
  const weird = createSpeechService({
    port: p,
    config: {
      load: vi.fn(
        async () =>
          ({ ttsModel: '', ttsVoice: ' ', ttsSpeed: -1, ttsFormat: '' }) as AppConfigValues,
      ),
    },
  });
  await weird.synthesize({ text: '嗨' });
  expect(p.synthesize).toHaveBeenLastCalledWith({
    text: '嗨',
    voice: 'alloy',
    speed: 1,
    format: 'mp3',
  });
});

test('校验空文本与超长文本（上限 4000 字），配置失败报 CONFIG_INVALID', async () => {
  const service = createSpeechService({ port: port() });
  await expect(service.synthesize({ text: '   ' })).rejects.toThrow('朗读文本为空');
  await expect(
    service.synthesize({ text: '字'.repeat(SPEECH_REQUEST_MAX_CHARS + 1) }),
  ).rejects.toThrow(String(SPEECH_REQUEST_MAX_CHARS));
  const broken = createSpeechService({ port: port(), config: configAccess({}, true) });
  await expect(broken.synthesize({ text: '嗨' })).rejects.toMatchObject({ code: 'CONFIG_INVALID' });
});

test('listModels 与 probe 透传端口，probe 使用配置模型', async () => {
  const p = port();
  const service = createSpeechService({ port: p, config: configAccess() });
  expect(await service.listModels()).toEqual(['tts-1']);
  expect(await service.probe()).toEqual({ model: 'tts-1', models: ['tts-1'] });
  expect(p.probe).toHaveBeenCalledWith('tts-model');
  const plain = createSpeechService({ port: p });
  await plain.probe();
  expect(p.probe).toHaveBeenLastCalledWith(undefined);
  const broken = createSpeechService({ port: p, config: configAccess({}, true) });
  await expect(broken.probe()).rejects.toMatchObject({ code: 'CONFIG_INVALID' });
});

test('英文 locale：空文本与超长文本提示为英文，不传参保持简体', async () => {
  const service = createSpeechService({ port: port() });
  await expect(service.synthesize({ text: '   ' }, 'en')).rejects.toThrow(
    'Read-aloud text is empty',
  );
  await expect(
    service.synthesize({ text: '字'.repeat(SPEECH_REQUEST_MAX_CHARS + 1) }, 'en'),
  ).rejects.toThrow(`exceeds ${SPEECH_REQUEST_MAX_CHARS} characters`);
  await expect(service.synthesize({ text: '   ' })).rejects.toThrow('朗读文本为空');
});
