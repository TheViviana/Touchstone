/**
 * 全局语音输入（STT）运行时：浏览器侧用 MediaRecorder 录音，Rust 出口上传 `/v1/audio/transcriptions`。
 * 同一时间只允许一个录音任务；开始录音前先停掉朗读，避免把朗读声录回去；
 * 取消、切换页面或卸载时立即停止麦克风并中断转写请求；单次录音上限 120 秒 / 25MB。
 */
import { translate } from '@kernel';
import { STT_MAX_RECORD_SECONDS } from '@services';
import type { SttService } from '@services';
import { documentLocale } from '../i18n/current-locale';
import { stopSpeech } from '../speech/speech-runtime';

export type DictationStatus = 'idle' | 'starting' | 'recording' | 'transcribing' | 'error';

export interface DictationSnapshot {
  /** 是否已接入语音转写服务；未接入时不显示录音按钮，避免空按钮。 */
  available: boolean;
  scope: string | null;
  status: DictationStatus;
  elapsedMs: number;
  message: string | null;
  error: string | null;
}

export interface RecordedAudio {
  bytes: Uint8Array;
  mediaType: string;
  filename: string;
}

export interface VoiceRecorder {
  /** 请求麦克风权限并开始录音；失败时抛出带中文原因的 Error。 */
  start(): Promise<void>;
  /** 停止录音并返回音频数据。 */
  stop(): Promise<RecordedAudio>;
  /** 立即停止并丢弃音频（取消/卸载）。 */
  cancel(): void;
}

export type RecorderFactory = () => VoiceRecorder;

const IDLE: Omit<DictationSnapshot, 'available'> = {
  scope: null,
  status: 'idle',
  elapsedMs: 0,
  message: null,
  error: null,
};

const RECORDER_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/ogg;codecs=opus',
];

function baseMediaType(mime: string): string {
  const base = (mime || '').split(';')[0]?.trim().toLowerCase() ?? '';
  return base.startsWith('audio/') ? base : 'audio/webm';
}

function filenameForType(mediaType: string): string {
  if (mediaType.includes('mp4')) return 'audio.mp4';
  if (mediaType.includes('ogg')) return 'audio.ogg';
  if (mediaType.includes('wav')) return 'audio.wav';
  if (mediaType.includes('mpeg')) return 'audio.mp3';
  return 'audio.webm';
}

async function readBlob(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () =>
      reject(new Error(translate(documentLocale(), 'runtime.dictation.readFailed')));
    reader.readAsArrayBuffer(blob);
  });
}

function microphoneError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : '';
  const locale = documentLocale();
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return translate(locale, 'runtime.dictation.mic.denied');
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return translate(locale, 'runtime.dictation.mic.notFound');
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return translate(locale, 'runtime.dictation.mic.busy');
  }
  if (name === 'NotSupportedError') {
    return translate(locale, 'runtime.dictation.mic.unsupported');
  }
  return message || translate(locale, 'runtime.dictation.mic.startFailed');
}

/** 默认录音器：navigator.mediaDevices.getUserMedia + MediaRecorder（无需额外权限或依赖）。 */
export function createBrowserRecorder(): VoiceRecorder {
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let cancelled = false;
  let stopped: Promise<RecordedAudio> | null = null;

  const release = (): void => {
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
  };

  const mimeType = (): string => {
    if (typeof MediaRecorder === 'undefined') return '';
    if (typeof MediaRecorder.isTypeSupported !== 'function') return '';
    return RECORDER_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
  };

  return {
    async start() {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        throw Object.assign(
          new Error(translate(documentLocale(), 'runtime.dictation.unsupported.context')),
          {
            name: 'NotSupportedError',
          },
        );
      }
      if (typeof MediaRecorder === 'undefined') {
        throw Object.assign(
          new Error(translate(documentLocale(), 'runtime.dictation.unsupported.encoder')),
          {
            name: 'NotSupportedError',
          },
        );
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferred = mimeType();
      try {
        recorder = preferred
          ? new MediaRecorder(stream, { mimeType: preferred })
          : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }
      chunks = [];
      cancelled = false;
      stopped = null;
      const active = recorder;
      active.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      };
      active.start();
    },

    stop() {
      if (stopped) return stopped;
      const active = recorder;
      stopped = new Promise<RecordedAudio>((resolve, reject) => {
        if (!active || active.state === 'inactive') {
          release();
          resolve({ bytes: new Uint8Array(), mediaType: 'audio/webm', filename: 'audio.webm' });
          return;
        }
        active.onstop = () => {
          const declared = baseMediaType(active.mimeType || '');
          const mediaType = cancelled ? 'audio/webm' : declared;
          const data = new Blob(chunks, { type: mediaType });
          chunks = [];
          release();
          if (cancelled) {
            resolve({ bytes: new Uint8Array(), mediaType, filename: filenameForType(mediaType) });
            return;
          }
          void readBlob(data).then(
            (bytes) => resolve({ bytes, mediaType, filename: filenameForType(mediaType) }),
            (error: unknown) =>
              reject(
                error instanceof Error
                  ? error
                  : new Error(translate(documentLocale(), 'runtime.dictation.readFailed')),
              ),
          );
        };
        try {
          active.stop();
        } catch {
          release();
          resolve({ bytes: new Uint8Array(), mediaType: 'audio/webm', filename: 'audio.webm' });
        }
      });
      return stopped;
    },

    cancel() {
      cancelled = true;
      chunks = [];
      const active = recorder;
      if (active && active.state !== 'inactive') {
        try {
          active.stop();
        } catch {
          // 已停止时忽略
        }
      }
      recorder = null;
      release();
    },
  };
}

let configured: SttService | undefined;
let recorderFactory: RecorderFactory = createBrowserRecorder;
let snapshot: DictationSnapshot = { ...IDLE, available: false };
const listeners = new Set<() => void>();
let token = 0;
let activeScope: string | null = null;
let activeOnText: ((text: string) => void) | null = null;
let activeRecorder: VoiceRecorder | null = null;
let activeController: AbortController | null = null;
let startedAt = 0;
let ticker: ReturnType<typeof setInterval> | null = null;
let finalizing = false;

function idleSnapshot(): DictationSnapshot {
  return { ...IDLE, available: configured !== undefined };
}

function emit(next: DictationSnapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

function clearTicker(): void {
  if (ticker !== null) {
    clearInterval(ticker);
    ticker = null;
  }
}

function activeSnapshot(
  status: DictationStatus,
  elapsedMs: number,
  message: string,
): DictationSnapshot {
  return {
    available: configured !== undefined,
    scope: activeScope,
    status,
    elapsedMs,
    message,
    error: null,
  };
}

function isBusy(): boolean {
  return (
    snapshot.status === 'starting' ||
    snapshot.status === 'recording' ||
    snapshot.status === 'transcribing'
  );
}

export function configureDictation(service?: SttService, factory?: RecorderFactory): void {
  cancelDictation();
  configured = service;
  recorderFactory = factory ?? createBrowserRecorder;
  emit(idleSnapshot());
}

export function subscribeDictation(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getDictationSnapshot(): DictationSnapshot {
  return snapshot;
}

export function hasDictationService(): boolean {
  return configured !== undefined;
}

export function formatDictationElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = String(Math.floor(total / 60)).padStart(2, '0');
  const seconds = String(total % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

/** 开始录音；同一时间只保留一个录音任务，空白/未接入服务会给出明确错误。 */
export async function startDictation(
  scope: string,
  options: { onText?: (text: string) => void } = {},
): Promise<void> {
  if (isBusy()) cancelDictation();
  stopSpeech();
  const myToken = ++token;
  finalizing = false;
  activeScope = scope;
  activeOnText = options.onText ?? null;
  activeController = null;
  if (!configured) {
    activeScope = null;
    activeOnText = null;
    emit({
      available: false,
      scope,
      status: 'error',
      elapsedMs: 0,
      message: null,
      error: translate(documentLocale(), 'runtime.dictation.notConfigured'),
    });
    return;
  }
  const recorder = recorderFactory();
  activeRecorder = recorder;
  emit(
    activeSnapshot('starting', 0, translate(documentLocale(), 'runtime.dictation.status.starting')),
  );
  try {
    await recorder.start();
  } catch (error) {
    if (myToken !== token) return;
    recorder.cancel();
    activeRecorder = null;
    activeScope = null;
    activeOnText = null;
    emit({
      available: true,
      scope,
      status: 'error',
      elapsedMs: 0,
      message: null,
      error: microphoneError(error),
    });
    return;
  }
  if (myToken !== token) {
    recorder.cancel();
    return;
  }
  startedAt = Date.now();
  emit(
    activeSnapshot(
      'recording',
      0,
      translate(documentLocale(), 'runtime.dictation.status.recording'),
    ),
  );
  ticker = setInterval(() => {
    if (myToken !== token || !activeRecorder) return;
    const elapsed = Date.now() - startedAt;
    if (elapsed >= STT_MAX_RECORD_SECONDS * 1000) {
      clearTicker();
      void finalize(myToken);
      return;
    }
    emit(
      activeSnapshot(
        'recording',
        elapsed,
        translate(documentLocale(), 'runtime.dictation.status.recording'),
      ),
    );
  }, 250);
}

async function finalize(myToken: number): Promise<void> {
  if (myToken !== token || !activeRecorder || finalizing) return;
  finalizing = true;
  clearTicker();
  const recorder = activeRecorder;
  const elapsed = Date.now() - startedAt;
  const scope = activeScope ?? '';
  const onText = activeOnText;
  emit(
    activeSnapshot(
      'transcribing',
      elapsed,
      translate(documentLocale(), 'runtime.dictation.status.transcribing'),
    ),
  );
  const controller = new AbortController();
  activeController = controller;
  try {
    const audio = await recorder.stop();
    if (myToken !== token) return;
    activeRecorder = null;
    if (audio.bytes.length === 0) {
      activeController = null;
      activeScope = null;
      activeOnText = null;
      finalizing = false;
      token += 1;
      emit(idleSnapshot());
      return;
    }
    const locale = documentLocale();
    if (!configured) {
      throw new Error(translate(locale, 'runtime.dictation.notConfigured'));
    }
    const result = await configured.transcribe(
      {
        audio: audio.bytes,
        mediaType: audio.mediaType,
        filename: audio.filename,
        signal: controller.signal,
      },
      locale,
    );
    if (myToken !== token) return;
    activeController = null;
    activeRecorder = null;
    activeScope = null;
    activeOnText = null;
    finalizing = false;
    token += 1;
    emit(idleSnapshot());
    const text = result.text.trim();
    if (text !== '' && onText) onText(text);
  } catch (error) {
    if (myToken !== token) return;
    activeController = null;
    activeRecorder = null;
    activeScope = null;
    activeOnText = null;
    finalizing = false;
    token += 1;
    const name = error instanceof Error ? error.name : '';
    const code = (error as { code?: string } | null)?.code;
    if (
      controller.signal.aborted ||
      name === 'AbortError' ||
      name === 'CANCELLED' ||
      code === 'CANCELLED'
    ) {
      emit(idleSnapshot());
      return;
    }
    emit({
      available: configured !== undefined,
      scope,
      status: 'error',
      elapsedMs: 0,
      message: null,
      error:
        error instanceof Error
          ? error.message
          : translate(documentLocale(), 'runtime.dictation.failed'),
    });
  }
}

/** 停止录音并开始转写；若正在请求权限或转写，则等同于取消。 */
export function stopDictation(): void {
  if (snapshot.status === 'recording' && activeRecorder) {
    void finalize(token);
    return;
  }
  if (snapshot.status === 'starting' || snapshot.status === 'transcribing') {
    cancelDictation();
  }
}

/** 立即停止并丢弃录音，或中断正在进行的转写请求。 */
export function cancelDictation(): void {
  token += 1;
  finalizing = false;
  clearTicker();
  activeController?.abort();
  activeController = null;
  activeRecorder?.cancel();
  activeRecorder = null;
  activeScope = null;
  activeOnText = null;
  if (
    snapshot.status !== 'idle' ||
    snapshot.scope !== null ||
    snapshot.available !== (configured !== undefined)
  ) {
    emit(idleSnapshot());
  }
}

/** 页面卸载时停掉该作用域的录音/转写，并清掉该作用域留下的错误提示。 */
export function cancelDictationScope(scope: string): void {
  if (snapshot.scope === scope && (snapshot.status !== 'idle' || snapshot.error !== null)) {
    cancelDictation();
  }
}
