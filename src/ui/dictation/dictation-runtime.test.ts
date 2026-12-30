import type { SttService } from '@services';
import { afterEach, expect, test, vi } from 'vitest';
import {
  cancelDictation,
  cancelDictationScope,
  configureDictation,
  createBrowserRecorder,
  formatDictationElapsed,
  getDictationSnapshot,
  hasDictationService,
  startDictation,
  stopDictation,
  subscribeDictation,
  type RecordedAudio,
  type VoiceRecorder,
} from './dictation-runtime';

const AUDIO: RecordedAudio = {
  bytes: new Uint8Array([1, 2, 3]),
  mediaType: 'audio/webm',
  filename: 'audio.webm',
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function service(overrides: Partial<SttService> = {}): SttService {
  return {
    listModels: vi.fn(async () => ['whisper-1']),
    probe: vi.fn(async () => ({ model: 'whisper-1', models: ['whisper-1'] })),
    transcribe: vi.fn(async () => ({ text: ' 你好世界 ', model: 'whisper-1' })),
    ...overrides,
  };
}

function recorder(overrides: Partial<VoiceRecorder> = {}): VoiceRecorder {
  return {
    start: vi.fn(async () => undefined),
    stop: vi.fn(async () => AUDIO),
    cancel: vi.fn(),
    ...overrides,
  };
}

function namedError(name: string, message = ''): Error {
  return Object.assign(new Error(message), { name });
}

afterEach(() => {
  configureDictation(undefined);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('未接入转写服务时按钮不可用（available=false），直接开始会给出明确错误', async () => {
  configureDictation(undefined);
  expect(hasDictationService()).toBe(false);
  expect(getDictationSnapshot().available).toBe(false);
  const onText = vi.fn();
  await startDictation('chat', { onText });
  expect(getDictationSnapshot()).toMatchObject({
    available: false,
    scope: 'chat',
    status: 'error',
    error: '语音转写服务未接入：请在「设置 → 语音」中配置语音转写',
  });
  expect(onText).not.toHaveBeenCalled();
});

test('完整流程：请求权限 → 录音计时 → 停止转写 → 回传文本并回到空闲', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-25T10:00:00Z'));
  const transcribe = deferred<{ text: string; model: string }>();
  const svc = service({ transcribe: vi.fn(() => transcribe.promise) });
  const rec = recorder();
  configureDictation(svc, () => rec);
  expect(getDictationSnapshot().available).toBe(true);
  const seen: string[] = [];
  const unsubscribe = subscribeDictation(() => seen.push(getDictationSnapshot().status));
  const onText = vi.fn();

  const started = startDictation('chat', { onText });
  expect(getDictationSnapshot()).toMatchObject({
    scope: 'chat',
    status: 'starting',
    message: '正在请求麦克风权限…',
  });
  await started;
  expect(getDictationSnapshot()).toMatchObject({
    scope: 'chat',
    status: 'recording',
    elapsedMs: 0,
  });
  expect(rec.start).toHaveBeenCalledTimes(1);

  await vi.advanceTimersByTimeAsync(3000);
  expect(getDictationSnapshot().elapsedMs).toBe(3000);
  stopDictation();
  expect(getDictationSnapshot()).toMatchObject({ scope: 'chat', status: 'transcribing' });
  await vi.waitFor(() => expect(rec.stop).toHaveBeenCalledTimes(1));
  expect(svc.transcribe).toHaveBeenCalledWith(
    {
      audio: AUDIO.bytes,
      mediaType: 'audio/webm',
      filename: 'audio.webm',
      signal: expect.any(AbortSignal),
    },
    'zh-Hans',
  );
  transcribe.resolve({ text: ' 你好世界 ', model: 'whisper-1' });
  await vi.waitFor(() => expect(getDictationSnapshot().status).toBe('idle'));
  expect(getDictationSnapshot()).toMatchObject({ scope: null, available: true });
  expect(onText).toHaveBeenCalledWith('你好世界');
  expect(seen[0]).toBe('starting');
  expect(seen[1]).toBe('recording');
  expect(seen.slice(-2)).toEqual(['transcribing', 'idle']);
  expect(new Set(seen)).toEqual(new Set(['starting', 'recording', 'transcribing', 'idle']));
  unsubscribe();
});

test('麦克风权限被拒绝与常见设备错误给出中文原因，且不进入录音', async () => {
  const cases: Array<[Error, string]> = [
    [namedError('NotAllowedError'), '麦克风权限被拒绝'],
    [namedError('NotFoundError'), '未检测到可用的麦克风设备'],
    [namedError('NotReadableError'), '麦克风被其他应用占用'],
    [namedError('NotSupportedError'), '当前环境不支持麦克风录音'],
    [namedError('OtherError', '设备异常'), '设备异常'],
    [namedError(''), '无法开始录音'],
  ];
  for (const [error, expected] of cases) {
    const rec = recorder({
      start: vi.fn(async () => {
        throw error;
      }),
    });
    configureDictation(service(), () => rec);
    await startDictation('chat');
    expect(getDictationSnapshot()).toMatchObject({ scope: 'chat', status: 'error' });
    expect(getDictationSnapshot().error).toContain(expected);
    expect(rec.cancel).toHaveBeenCalledTimes(1);
  }
});

test('转写失败显示原因且不回传文本；空录音（被取消）直接回到空闲', async () => {
  configureDictation(
    service({
      transcribe: vi.fn(async () => {
        throw new Error('转写服务不可用');
      }),
    }),
    () => recorder(),
  );
  const onText = vi.fn();
  await startDictation('note', { onText });
  stopDictation();
  await vi.waitFor(() => expect(getDictationSnapshot().status).toBe('error'));
  expect(getDictationSnapshot().error).toBe('转写服务不可用');
  expect(onText).not.toHaveBeenCalled();

  const svc = service({
    transcribe: vi.fn(async () => ({ text: '不应出现', model: 'whisper-1' })),
  });
  const empty = recorder({ stop: vi.fn(async () => ({ ...AUDIO, bytes: new Uint8Array() })) });
  configureDictation(svc, () => empty);
  await startDictation('note', { onText });
  stopDictation();
  await vi.waitFor(() => expect(getDictationSnapshot().status).toBe('idle'));
  expect(svc.transcribe).not.toHaveBeenCalled();
  expect(onText).not.toHaveBeenCalled();
});

test('取消录音/转写与作用域卸载都会停止麦克风并中断请求', async () => {
  const transcribe = deferred<{ text: string; model: string }>();
  const rec = recorder();
  const svc = service({ transcribe: vi.fn(() => transcribe.promise) });
  configureDictation(svc, () => rec);
  await startDictation('chat');
  cancelDictation();
  expect(rec.cancel).toHaveBeenCalledTimes(1);
  expect(getDictationSnapshot().status).toBe('idle');

  // 转写中取消：AbortSignal 触发且不进入错误态
  let capturedSignal: AbortSignal | undefined;
  const pending = deferred<{ text: string; model: string }>();
  const cancelling = service({
    transcribe: vi.fn((input: { signal?: AbortSignal }) => {
      capturedSignal = input.signal;
      input.signal?.addEventListener('abort', () => {
        pending.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      });
      return pending.promise;
    }),
  });
  const rec2 = recorder();
  configureDictation(cancelling, () => rec2);
  await startDictation('chat');
  stopDictation();
  await vi.waitFor(() => expect(capturedSignal).toBeDefined());
  stopDictation();
  expect(capturedSignal?.aborted).toBe(true);
  expect(getDictationSnapshot().status).toBe('idle');
  await Promise.resolve();

  // 作用域卸载只取消当前作用域的录音，并清掉该作用域错误
  configureDictation(service(), () => recorder({ start: vi.fn(async () => undefined) }));
  await startDictation('note');
  cancelDictationScope('chat');
  expect(getDictationSnapshot().status).toBe('recording');
  cancelDictationScope('note');
  expect(getDictationSnapshot().status).toBe('idle');
});

test('同一时间只允许一个录音任务；开始新录音会取消旧录音', async () => {
  const first = recorder();
  const second = recorder();
  const records = [first, second];
  configureDictation(service(), () => records.shift()!);
  await startDictation('chat');
  expect(getDictationSnapshot().scope).toBe('chat');
  await startDictation('note');
  expect(first.cancel).toHaveBeenCalledTimes(1);
  expect(getDictationSnapshot().scope).toBe('note');
  expect(getDictationSnapshot().status).toBe('recording');
  cancelDictation();
});

test('单次录音到 120 秒自动停止并转写；格式化为 mm:ss', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-25T10:00:00Z'));
  const rec = recorder();
  configureDictation(service(), () => rec);
  await startDictation('chat');
  await vi.advanceTimersByTimeAsync(120_000);
  await vi.waitFor(() => expect(rec.stop).toHaveBeenCalledTimes(1));
  await vi.waitFor(() => expect(getDictationSnapshot().status).toBe('idle'));
  expect(formatDictationElapsed(0)).toBe('00:00');
  expect(formatDictationElapsed(65_900)).toBe('01:05');
  expect(formatDictationElapsed(-5)).toBe('00:00');
});

test('请求权限或转写过程中点击停止等同取消；重复停止不重复提交', async () => {
  const startDeferred = deferred<void>();
  const rec = recorder({ start: vi.fn(() => startDeferred.promise) });
  configureDictation(service(), () => rec);
  const started = startDictation('chat');
  stopDictation();
  expect(getDictationSnapshot().status).toBe('idle');
  expect(rec.cancel).toHaveBeenCalledTimes(1);
  startDeferred.resolve();
  await started;
  expect(getDictationSnapshot().status).toBe('idle');
  expect(rec.cancel).toHaveBeenCalledTimes(2);
});

test('默认浏览器录音器：权限请求、录音、停止返回字节；取消丢弃；不支持环境给出原因', async () => {
  const stopTrack = vi.fn();
  const stream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
  const getUserMedia = vi.fn(async () => stream);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  class FakeMediaRecorder {
    static isTypeSupported = (type: string) => type === 'audio/mp4';
    state = 'inactive';
    mimeType = 'audio/mp4';
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() {
      this.state = 'recording';
    }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['abc'], { type: 'audio/mp4' }) });
      this.onstop?.();
    }
  }
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  const recorderA = createBrowserRecorder();
  await recorderA.start();
  expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
  const audio = await recorderA.stop();
  expect(audio.mediaType).toBe('audio/mp4');
  expect(audio.filename).toBe('audio.mp4');
  expect([...audio.bytes]).toEqual([97, 98, 99]);
  expect(stopTrack).toHaveBeenCalledTimes(1);
  // 重复 stop 复用同一结果
  await expect(recorderA.stop()).resolves.toEqual(audio);

  const recCancel = createBrowserRecorder();
  await recCancel.start();
  recCancel.cancel();
  expect(stopTrack).toHaveBeenCalledTimes(2);
  const cancelled = await recCancel.stop();
  expect(cancelled.bytes).toHaveLength(0);
  const stopped = createBrowserRecorder();
  expect((await stopped.stop()).bytes).toHaveLength(0);

  // 无 MediaRecorder 或无 getUserMedia 时给出 NotSupportedError
  vi.stubGlobal('MediaRecorder', undefined);
  await expect(createBrowserRecorder().start()).rejects.toMatchObject({
    name: 'NotSupportedError',
  });
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  vi.stubGlobal('navigator', {});
  await expect(createBrowserRecorder().start()).rejects.toMatchObject({
    name: 'NotSupportedError',
  });
});

test('默认录音器覆盖各音频格式文件名、无能力检测/构造回落与停止异常', async () => {
  const stopTrack = vi.fn();
  const stream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(async () => stream) } });
  const makeRecorderClass = (
    mime: string,
    options: {
      rows?: Array<Blob | { size: number }>;
      support?: 'all' | 'none' | 'none-fn';
      throwWithOptions?: boolean;
      throwOnStop?: boolean;
    } = {},
  ) => {
    class Fake {
      static isTypeSupported?: (type: string) => boolean;
      state = 'inactive';
      mimeType = mime;
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      constructor(_stream: unknown, opts?: { mimeType?: string }) {
        if (options.throwWithOptions && opts) throw new Error('bad options');
      }
      start() {
        this.state = 'recording';
      }
      stop() {
        if (options.throwOnStop) throw new Error('stop failed');
        this.state = 'inactive';
        for (const row of options.rows ?? [new Blob(['x'], { type: mime })]) {
          this.ondataavailable?.({ data: row as Blob });
        }
        this.onstop?.();
      }
    }
    if (options.support === 'all') Fake.isTypeSupported = () => true;
    else if (options.support === 'none') Fake.isTypeSupported = () => false;
    else if (options.support === 'none-fn') delete Fake.isTypeSupported;
    return Fake;
  };

  const cases: Array<[string, string]> = [
    ['audio/webm', 'audio.webm'],
    ['audio/ogg;codecs=opus', 'audio.ogg'],
    ['audio/wav', 'audio.wav'],
    ['audio/mpeg', 'audio.mp3'],
  ];
  for (const [mime, filename] of cases) {
    vi.stubGlobal(
      'MediaRecorder',
      makeRecorderClass(mime, {
        support: 'all',
        rows: [{ size: 0 }, new Blob(['abc'], { type: mime })],
      }),
    );
    const rec = createBrowserRecorder();
    await rec.start();
    const audio = await rec.stop();
    expect(audio.mediaType).toBe(mime.split(';')[0]);
    expect(audio.filename).toBe(filename);
  }

  // 无 isTypeSupported 或全部不支持：不传 mimeType 选项
  for (const support of ['none-fn', 'none'] as const) {
    vi.stubGlobal('MediaRecorder', makeRecorderClass('audio/webm', { support }));
    const rec = createBrowserRecorder();
    await rec.start();
    expect((await rec.stop()).filename).toBe('audio.webm');
  }

  // 带 mimeType 构造失败后回落无参构造
  vi.stubGlobal(
    'MediaRecorder',
    makeRecorderClass('audio/webm', { support: 'all', throwWithOptions: true }),
  );
  const recFallback = createBrowserRecorder();
  await recFallback.start();
  expect((await recFallback.stop()).bytes).toHaveLength(1);

  // 底层 stop 抛错时返回空音频而不是卡住
  vi.stubGlobal(
    'MediaRecorder',
    makeRecorderClass('audio/webm', { support: 'all', throwOnStop: true }),
  );
  const recThrow = createBrowserRecorder();
  await recThrow.start();
  const failed = await recThrow.stop();
  expect(failed.bytes).toHaveLength(0);
  expect(stopTrack).toHaveBeenCalled();
});

test('默认录音器：无 Blob.arrayBuffer 时走 FileReader；停止途中取消丢弃录音', async () => {
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: vi.fn(async () => ({ getTracks: () => [] })) },
  });
  const chunks = [new Uint8Array([7, 8]).buffer];
  class FakeReader {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    result: ArrayBuffer | null = null;
    readAsArrayBuffer() {
      this.result = chunks[0]!;
      this.onload?.();
    }
  }
  vi.stubGlobal('FileReader', FakeReader);
  class FakeBlob {
    constructor(
      public parts: unknown[],
      public options?: { type?: string },
    ) {}
    get type() {
      return this.options?.type ?? '';
    }
  }
  vi.stubGlobal('Blob', FakeBlob);

  class DeferredRecorder {
    static isTypeSupported = () => true;
    static latest: DeferredRecorder | null = null;
    state = 'recording';
    mimeType = 'audio/mp4';
    ondataavailable: ((event: { data: unknown }) => void) | null = null;
    onstop: (() => void) | null = null;
    constructor() {
      DeferredRecorder.latest = this;
    }
    start() {}
    stop() {
      this.state = 'inactive';
    }
  }
  vi.stubGlobal('MediaRecorder', DeferredRecorder);
  const rec = createBrowserRecorder();
  await rec.start();
  const pending = rec.stop();
  DeferredRecorder.latest!.ondataavailable?.({ data: { size: 3 } });
  DeferredRecorder.latest!.onstop?.();
  expect([...(await pending).bytes]).toEqual([7, 8]);

  const recCancel = createBrowserRecorder();
  await recCancel.start();
  const pendingCancel = recCancel.stop();
  recCancel.cancel();
  DeferredRecorder.latest!.onstop?.();
  expect((await pendingCancel).bytes).toHaveLength(0);
});

test('权限请求失败后取消、转写中取消、AbortError 与非 Error 拒绝都正确处理', async () => {
  // 请求权限途中取消，随后失败不再弹错
  const startDeferred = deferred<void>();
  configureDictation(service(), () =>
    recorder({
      start: vi.fn(() => startDeferred.promise),
    }),
  );
  const started = startDictation('chat');
  stopDictation();
  startDeferred.reject(new Error('late'));
  await started;
  expect(getDictationSnapshot().status).toBe('idle');

  // 停止录音等待期间取消：结果被丢弃
  const stopDeferred = deferred<RecordedAudio>();
  const rec = recorder({ stop: vi.fn(() => stopDeferred.promise) });
  configureDictation(service(), () => rec);
  await startDictation('chat');
  stopDictation();
  cancelDictation();
  stopDeferred.resolve(AUDIO);
  await Promise.resolve();
  expect(getDictationSnapshot().status).toBe('idle');

  // 转写抛出 AbortError（未被取消）→ 回到空闲；非 Error 拒绝 → 通用失败原因
  configureDictation(
    service({
      transcribe: vi.fn(async () => {
        throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      }),
    }),
    () => recorder(),
  );
  await startDictation('chat');
  stopDictation();
  await vi.waitFor(() => expect(getDictationSnapshot().status).toBe('idle'));

  configureDictation(
    service({
      transcribe: vi.fn(async () => {
        throw 'boom';
      }),
    }),
    () => recorder(),
  );
  await startDictation('chat');
  stopDictation();
  await vi.waitFor(() => expect(getDictationSnapshot().status).toBe('error'));
  expect(getDictationSnapshot().error).toBe('转写失败');

  // 作用域卸载也会清掉该作用域的错误
  cancelDictationScope('chat');
  expect(getDictationSnapshot().status).toBe('idle');
  expect(getDictationSnapshot().error).toBeNull();
});
