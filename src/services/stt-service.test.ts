import type { AppConfigValues, SttPort } from '@ports';
import { expect, test, vi } from 'vitest';
import { createSttService, STT_MAX_AUDIO_BYTES } from './stt-service';

function port(overrides: Partial<SttPort> = {}): SttPort {
  return {
    listModels: vi.fn(async () => ['whisper-1']),
    probe: vi.fn(async () => ({ model: 'whisper-1', models: ['whisper-1'] })),
    transcribe: vi.fn(async () => ({ text: '你好', model: 'whisper-1' })),
    ...overrides,
  };
}

function configAccess(values: Partial<AppConfigValues> = {}, fail = false) {
  return {
    load: vi.fn(async () => {
      if (fail) throw new Error('broken');
      return { sttModel: ' whisper-large ', ...values } as AppConfigValues;
    }),
  };
}

test('transcribe 读取已保存转写模型并透传录音参数', async () => {
  const p = port();
  const service = createSttService({ port: p, config: configAccess() });
  const signal = new AbortController().signal;
  const result = await service.transcribe({
    audio: new Uint8Array([1, 2]),
    mediaType: 'audio/webm',
    filename: 'audio.webm',
    signal,
  });
  expect(result).toEqual({ text: '你好', model: 'whisper-1' });
  expect(p.transcribe).toHaveBeenCalledWith({
    audio: new Uint8Array([1, 2]),
    mediaType: 'audio/webm',
    filename: 'audio.webm',
    model: 'whisper-large',
    signal,
  });
});

test('无配置时使用自动发现模型；listModels 与 probe 走同一端口', async () => {
  const p = port();
  const plain = createSttService({ port: p });
  await plain.transcribe({ audio: new Uint8Array([1]) });
  expect(p.transcribe).toHaveBeenLastCalledWith({ audio: new Uint8Array([1]) });
  expect(await plain.listModels()).toEqual(['whisper-1']);
  expect(await plain.probe()).toEqual({ model: 'whisper-1', models: ['whisper-1'] });
  expect(p.probe).toHaveBeenCalledWith(undefined);

  const configured = createSttService({
    port: p,
    config: configAccess({ sttModel: ' whisper-large ' }),
  });
  await configured.probe();
  expect(p.probe).toHaveBeenLastCalledWith('whisper-large');
});

test('空录音、超限录音与配置读取失败给出明确错误', async () => {
  const p = port();
  const service = createSttService({ port: p, config: configAccess() });
  await expect(service.transcribe({ audio: new Uint8Array() })).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: '录音为空，无法转写',
  });
  const big = new Uint8Array(STT_MAX_AUDIO_BYTES + 1);
  await expect(service.transcribe({ audio: big })).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  expect(p.transcribe).not.toHaveBeenCalled();

  const broken = createSttService({ port: p, config: configAccess({}, true) });
  await expect(broken.probe()).rejects.toMatchObject({ code: 'CONFIG_INVALID' });
  await expect(broken.transcribe({ audio: new Uint8Array([1]) })).rejects.toMatchObject({
    code: 'CONFIG_INVALID',
  });
});

test('英文 locale：空录音与超限录音提示为英文，不传参保持简体', async () => {
  const service = createSttService({ port: port() });
  await expect(service.transcribe({ audio: new Uint8Array() }, 'en')).rejects.toThrow(
    'The recording is empty and cannot be transcribed',
  );
  const big = new Uint8Array(STT_MAX_AUDIO_BYTES + 1);
  await expect(service.transcribe({ audio: big }, 'en')).rejects.toThrow(
    `limit of ${STT_MAX_AUDIO_BYTES / 1024 / 1024} MB`,
  );
});
