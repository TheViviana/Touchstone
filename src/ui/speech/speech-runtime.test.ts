import type { SpeechService } from '@services';
import { afterEach, expect, test, vi } from 'vitest';
import {
  configureSpeech,
  getSpeechSnapshot,
  hasSpeechService,
  isSpeaking,
  playAudioPreview,
  resetSpeechPlayer,
  speakText,
  stopSpeech,
  stopSpeechScope,
  subscribeSpeech,
  toggleSpeech,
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

function player(
  overrides: Partial<{
    play: (bytes: Uint8Array, mediaType: string) => Promise<void>;
    stop: () => void;
  }> = {},
) {
  return {
    play: vi.fn(async () => undefined),
    stop: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  stopSpeech();
  configureSpeech(undefined, player());
  resetSpeechPlayer();
  vi.restoreAllMocks();
});

test('空文本与未接入服务给出明确错误，不默默忽略', async () => {
  configureSpeech(service(), player());
  await speakText('task:empty', '   ');
  expect(getSpeechSnapshot()).toMatchObject({
    taskId: 'task:empty',
    scope: 'task',
    status: 'error',
    error: '没有可朗读的内容',
  });
  configureSpeech(undefined, player());
  expect(hasSpeechService()).toBe(false);
  await speakText('chat:1', '你好');
  expect(getSpeechSnapshot()).toMatchObject({
    scope: 'chat',
    status: 'error',
    error: expect.stringContaining('语音服务未接入'),
  });
});

test('单块文本依次经历合成中、朗读中与回到空闲，并通知订阅者', async () => {
  const synth = deferred<typeof AUDIO>();
  const play = deferred<void>();
  const p = player({ play: vi.fn(() => play.promise) });
  const svc = service({ synthesize: vi.fn(() => synth.promise) });
  configureSpeech(svc, p);
  const seen: string[] = [];
  const unsubscribe = subscribeSpeech(() => seen.push(getSpeechSnapshot().status));
  const task = speakText('chat:1', ' 你好。 ');
  expect(getSpeechSnapshot()).toMatchObject({
    taskId: 'chat:1',
    scope: 'chat',
    status: 'synthesizing',
  });
  expect(getSpeechSnapshot().message).toBe('正在合成语音…');
  expect(isSpeaking(getSpeechSnapshot(), 'chat:1')).toBe(true);
  synth.resolve(AUDIO);
  await vi.waitFor(() => expect(getSpeechSnapshot().status).toBe('playing'));
  expect(getSpeechSnapshot().message).toBe('正在朗读…');
  expect(p.play).toHaveBeenCalledWith(AUDIO.bytes, AUDIO.mediaType);
  expect(svc.synthesize).toHaveBeenCalledWith({ text: '你好。', signal: expect.any(AbortSignal) });
  play.resolve();
  await task;
  expect(getSpeechSnapshot()).toMatchObject({ status: 'idle', taskId: null, scope: null });
  expect(seen).toEqual(['synthesizing', 'playing', 'idle']);
  unsubscribe();
});

test('长文本按句分块逐段合成播放，并显示段落进度', async () => {
  const p = player();
  const svc = service();
  configureSpeech(svc, p);
  const first = '甲。'.repeat(800);
  const second = '乙。'.repeat(100);
  const task = speakText('note:1:full', first + second);
  await vi.waitFor(() => expect(getSpeechSnapshot().taskId).toBeNull());
  await task;
  // 1200 字上限：first 1600 字切为 2 段，second 200 字再 1 段；至少 2 段并逐段播放。
  expect(svc.synthesize.mock.calls.length).toBeGreaterThanOrEqual(2);
  expect(p.play).toHaveBeenCalledTimes(svc.synthesize.mock.calls.length);
  for (const call of svc.synthesize.mock.calls) {
    expect((call[0] as { text: string }).text.length).toBeLessThanOrEqual(1200);
  }
});

test('多段文本显示（1/N 段）进度信息', async () => {
  const synth = deferred<typeof AUDIO>();
  const svc = service({ synthesize: vi.fn(() => synth.promise) });
  configureSpeech(svc, player());
  const task = speakText('chat:2', '甲。'.repeat(900));
  expect(getSpeechSnapshot().message).toContain('（1/');
  stopSpeech();
  synth.resolve(AUDIO);
  await task;
  expect(getSpeechSnapshot().status).toBe('idle');
});

test('合成中停止会中止请求并立即回到空闲，迟到结果不会播放', async () => {
  const synth = deferred<typeof AUDIO>();
  const p = player();
  const svc = service({ synthesize: vi.fn(() => synth.promise) });
  configureSpeech(svc, p);
  const task = speakText('chat:stop', '你好');
  const signal = (svc.synthesize.mock.calls[0]![0] as { signal: AbortSignal }).signal;
  stopSpeech();
  expect(signal.aborted).toBe(true);
  expect(getSpeechSnapshot().status).toBe('idle');
  synth.resolve(AUDIO);
  await task;
  expect(p.play).not.toHaveBeenCalled();
});

test('合成失败给出原因；AbortError 视为取消；播放失败也被捕获', async () => {
  configureSpeech(
    service({
      synthesize: vi.fn(async () => {
        throw new Error('语音合成服务返回 507');
      }),
    }),
    player(),
  );
  await speakText('chat:err', '你好');
  expect(getSpeechSnapshot()).toMatchObject({
    status: 'error',
    error: '语音合成服务返回 507',
  });

  configureSpeech(
    service({
      synthesize: vi.fn(async () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        throw error;
      }),
    }),
    player(),
  );
  await speakText('chat:abort', '你好');
  expect(getSpeechSnapshot().status).toBe('idle');

  configureSpeech(
    service({
      synthesize: vi.fn(async () => {
        const error = new Error('cancelled');
        (error as { code?: string }).code = 'CANCELLED';
        throw error;
      }),
    }),
    player(),
  );
  await speakText('chat:cancel', '你好');
  expect(getSpeechSnapshot().status).toBe('idle');

  configureSpeech(
    service({
      synthesize: vi.fn(async () => {
        throw 'raw';
      }),
    }),
    player(),
  );
  await speakText('chat:raw', '你好');
  expect(getSpeechSnapshot()).toMatchObject({ status: 'error', error: '朗读失败' });

  configureSpeech(
    service(),
    player({
      play: vi.fn(async () => {
        throw new Error('音频播放失败');
      }),
    }),
  );
  await speakText('chat:play', '你好');
  expect(getSpeechSnapshot()).toMatchObject({ status: 'error', error: '音频播放失败' });
});

test('toggleSpeech 同一任务再次点击即停止；新任务替换旧任务；isSpeaking 判定', async () => {
  const synth = deferred<typeof AUDIO>();
  const svc = service({ synthesize: vi.fn(() => synth.promise) });
  configureSpeech(svc, player());
  toggleSpeech('chat:a', '第一段');
  expect(getSpeechSnapshot()).toMatchObject({ taskId: 'chat:a', status: 'synthesizing' });
  expect(isSpeaking(getSpeechSnapshot(), 'chat:a')).toBe(true);
  expect(isSpeaking(getSpeechSnapshot(), 'chat:b')).toBe(false);
  toggleSpeech('chat:a', '第一段');
  expect(getSpeechSnapshot().status).toBe('idle');
  expect(isSpeaking(getSpeechSnapshot(), 'chat:a')).toBe(false);

  const second = speakText('chat:b', '第二段');
  const third = speakText('chat:b', '又被替换');
  expect(svc.synthesize.mock.calls.length).toBeGreaterThanOrEqual(2);
  stopSpeech();
  synth.resolve(AUDIO);
  await Promise.all([second, third]);
  expect(getSpeechSnapshot().status).toBe('idle');
});

test('stopSpeechScope 只停止匹配作用域的朗读', async () => {
  const synth = deferred<typeof AUDIO>();
  configureSpeech(service({ synthesize: vi.fn(() => synth.promise) }), player());
  const task = speakText('note:1:full', '笔记内容');
  expect(getSpeechSnapshot().scope).toBe('note');
  stopSpeechScope('chat');
  expect(getSpeechSnapshot().status).toBe('synthesizing');
  stopSpeechScope('note');
  expect(getSpeechSnapshot().status).toBe('idle');
  synth.resolve(AUDIO);
  await task;
});

test('configureSpeech 会停止当前朗读；试听先停止朗读再播放同一通道', async () => {
  const p = player();
  const synth = deferred<typeof AUDIO>();
  configureSpeech(service({ synthesize: vi.fn(() => synth.promise) }), p);
  const task = speakText('chat:x', '你好');
  configureSpeech(service(), p);
  expect(getSpeechSnapshot().status).toBe('idle');
  synth.resolve(AUDIO);
  await task;
  expect(hasSpeechService()).toBe(true);

  await playAudioPreview(new Uint8Array([7]), 'audio/wav');
  expect(p.stop).toHaveBeenCalled();
  expect(p.play).toHaveBeenLastCalledWith(new Uint8Array([7]), 'audio/wav');
});

test('播放中停止会结算播放任务，不留下永不完成的等待方', async () => {
  const originalAudio = globalThis.Audio;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const holder: { audio: { paused: boolean } | null } = { audio: null };
  class HangingAudio {
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    paused = false;
    constructor(public src: string) {
      holder.audio = this;
    }
    play(): Promise<void> {
      // 播放开始后既不结束也不报错，只能由 stop 结算。
      return Promise.resolve();
    }
    pause(): void {
      this.paused = true;
    }
  }
  globalThis.Audio = HangingAudio as unknown as typeof Audio;
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
  try {
    resetSpeechPlayer();
    configureSpeech(service());
    const outcomes: string[] = [];
    void playAudioPreview(new Uint8Array([9]), 'audio/wav').then(
      () => outcomes.push('resolved'),
      () => outcomes.push('rejected'),
    );
    await vi.waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
    expect(outcomes).toEqual([]);

    stopSpeech();

    await vi.waitFor(() => expect(outcomes).toEqual(['rejected']));
    expect(holder.audio?.paused).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
  } finally {
    globalThis.Audio = originalAudio;
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  }
});

test('默认播放器使用 HTMLAudioElement 与 Object URL，不支持时给出明确错误', async () => {
  const originalAudio = globalThis.Audio;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  let mode: 'ok' | 'error' | 'reject' | 'throw' = 'ok';
  class FakeAudio {
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    paused = false;
    constructor(public src: string) {}
    play(): Promise<void> {
      if (mode === 'ok') {
        setTimeout(() => this.onended?.(), 0);
        return Promise.resolve();
      }
      if (mode === 'error') {
        this.onerror?.();
        return Promise.resolve();
      }
      if (mode === 'reject') return Promise.reject(new Error('blocked'));
      throw new Error('sync');
    }
    pause(): void {
      this.paused = true;
    }
  }
  globalThis.Audio = FakeAudio as unknown as typeof Audio;
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
  try {
    resetSpeechPlayer();
    configureSpeech(service());
    await speakText('chat:ok', '你好');
    expect(getSpeechSnapshot().status).toBe('idle');
    mode = 'error';
    await speakText('chat:bad', '你好');
    expect(getSpeechSnapshot().error).toContain('音频播放失败：格式不受支持');
    mode = 'reject';
    await speakText('chat:reject', '你好');
    expect(getSpeechSnapshot().error).toContain('浏览器拒绝了播放');
    mode = 'throw';
    await speakText('chat:throw', '你好');
    expect(getSpeechSnapshot().error).toContain('浏览器拒绝了播放');
    expect(URL.revokeObjectURL).toHaveBeenCalled();

    URL.createObjectURL = undefined as unknown as typeof URL.createObjectURL;
    resetSpeechPlayer();
    await speakText('chat:unsupported', '你好');
    expect(getSpeechSnapshot().error).toBe('当前环境不支持音频播放');
  } finally {
    globalThis.Audio = originalAudio;
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  }
});
