import type { SpeechService } from '@services';
import { afterEach, expect, test, vi } from 'vitest';
import {
  configureSpeech,
  getSpeechSnapshot,
  playAudioPreview,
  speakText,
  stopSpeech,
} from './speech-runtime';

const AUDIO = { bytes: new Uint8Array([1, 2]), mediaType: 'audio/mpeg', format: 'mp3' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function service(
  overrides: Partial<SpeechService> = {},
): SpeechService & { synthesize: ReturnType<typeof vi.fn> } {
  return {
    listModels: vi.fn(async () => ['tts-1']),
    probe: vi.fn(async () => ({ model: 'tts-1', models: ['tts-1'] })),
    synthesize: vi.fn(async () => AUDIO),
    ...overrides,
  } as SpeechService & { synthesize: ReturnType<typeof vi.fn> };
}

function player() {
  return {
    play: vi.fn(async (): Promise<void> => undefined),
    stop: vi.fn(),
  };
}

afterEach(() => {
  configureSpeech(undefined);
  window.localStorage.clear();
  delete document.documentElement.dataset.locale;
  document.documentElement.lang = '';
  vi.restoreAllMocks();
});

test('英文：朗读合成/朗读状态、分块进度与空文本提示为英文', async () => {
  document.documentElement.dataset.locale = 'en';
  const synth = deferred<typeof AUDIO>();
  const play = deferred<void>();
  const svc = service({ synthesize: vi.fn(() => synth.promise) });
  const p = player();
  p.play.mockImplementationOnce(() => play.promise);
  configureSpeech(svc, p);

  const task = speakText('chat:1', ' 你好。 ');
  expect(getSpeechSnapshot().message).toBe('Synthesizing speech…');
  expect(svc.synthesize).toHaveBeenCalledWith(
    { text: '你好。', signal: expect.any(AbortSignal) },
    'en',
  );
  synth.resolve(AUDIO);
  await vi.waitFor(() => expect(getSpeechSnapshot().status).toBe('playing'));
  expect(getSpeechSnapshot().message).toBe('Reading aloud…');
  play.resolve();
  await task;

  const long = '甲。'.repeat(900);
  const longTask = speakText('chat:2', long);
  expect(getSpeechSnapshot().message).toContain(' (segment 1/');
  stopSpeech();
  await longTask;
  expect(getSpeechSnapshot().status).toBe('idle');

  await speakText('chat:empty', '   ');
  expect(getSpeechSnapshot().error).toBe('There is no content to read aloud');

  configureSpeech(undefined, player());
  await speakText('chat:none', 'hello');
  expect(getSpeechSnapshot().error).toBe(
    'Speech service is not connected: configure a speech synthesis service in Settings → Speech',
  );
});

test('英文：试听播放失败与不支持的播放环境返回英文错误', async () => {
  document.documentElement.dataset.locale = 'en';
  const originalAudio = globalThis.Audio;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  try {
    URL.createObjectURL = vi.fn(() => 'blob:test');
    URL.revokeObjectURL = vi.fn();
    globalThis.Audio = undefined as unknown as typeof Audio;
    await expect(playAudioPreview(new Uint8Array([1]), 'audio/mpeg')).rejects.toThrow(
      'Audio playback is not supported in this environment',
    );

    class RejectingAudio {
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public src: string) {}
      play(): Promise<void> {
        return Promise.reject(new Error('blocked'));
      }
      pause(): void {
        // no-op
      }
    }
    globalThis.Audio = RejectingAudio as unknown as typeof Audio;
    await expect(playAudioPreview(new Uint8Array([1]), 'audio/mpeg')).rejects.toThrow(
      'Audio playback failed: the browser blocked playback',
    );
  } finally {
    globalThis.Audio = originalAudio;
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  }
});
