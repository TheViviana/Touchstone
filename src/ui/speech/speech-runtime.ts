/**
 * 全局朗读运行时（ADR 0046）：同一时间只允许一个朗读任务；
 * 开新任务 / 停止 / 页面卸载时中断当前音频与请求；长文本按句分块逐段合成播放。
 */
import { splitSpeechText, translate } from '@kernel';
import type { SpeechService } from '@services';
import { documentLocale } from '../i18n/current-locale';

export interface AudioPlayer {
  play(bytes: Uint8Array, mediaType: string): Promise<void>;
  stop(): void;
}

export type SpeechStatus = 'idle' | 'synthesizing' | 'playing' | 'error';

export interface SpeechSnapshot {
  taskId: string | null;
  scope: string | null;
  status: SpeechStatus;
  message: string | null;
  error: string | null;
}

const IDLE: SpeechSnapshot = {
  taskId: null,
  scope: null,
  status: 'idle',
  message: null,
  error: null,
};

let configured: SpeechService | undefined;
let activePlayer: AudioPlayer = createDefaultPlayer();
let snapshot: SpeechSnapshot = { ...IDLE };
const listeners = new Set<() => void>();
let token = 0;
let controller: AbortController | null = null;

function abortError(): Error {
  const error = new Error(translate(documentLocale(), 'runtime.speech.stopped'));
  error.name = 'AbortError';
  return error;
}

function createDefaultPlayer(): AudioPlayer {
  let audio: HTMLAudioElement | null = null;
  let url: string | null = null;
  /** 当前播放的结算入口：停止时必须结算，否则等待方永远挂着。 */
  let settlePending: ((error: Error) => void) | null = null;
  const cleanup = (): void => {
    const pending = settlePending;
    settlePending = null;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio = null;
    }
    if (url) {
      URL.revokeObjectURL(url);
      url = null;
    }
    pending?.(abortError());
  };
  return {
    stop: cleanup,
    async play(bytes, mediaType) {
      cleanup();
      if (typeof Audio === 'undefined' || typeof URL.createObjectURL !== 'function') {
        throw new Error(translate(documentLocale(), 'runtime.speech.unsupported'));
      }
      url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mediaType }));
      audio = new Audio(url);
      await new Promise<void>((resolve, reject) => {
        const element = audio!;
        let settled = false;
        const settle = (error?: Error): void => {
          if (settled) return;
          settled = true;
          settlePending = null;
          if (error) reject(error);
          else resolve();
        };
        settlePending = settle;
        element.onended = () => settle();
        element.onerror = () =>
          settle(new Error(translate(documentLocale(), 'runtime.speech.formatError')));
        try {
          const started = element.play();
          if (started && typeof started.catch === 'function') {
            void started.catch(() =>
              settle(new Error(translate(documentLocale(), 'runtime.speech.playRejected'))),
            );
          }
        } catch {
          settle(new Error(translate(documentLocale(), 'runtime.speech.playRejected')));
        }
      });
    },
  };
}

function emit(next: SpeechSnapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

function scopeOf(taskId: string): string {
  return taskId.split(':')[0] ?? taskId;
}

export function configureSpeech(service?: SpeechService, player?: AudioPlayer): void {
  stopSpeech();
  configured = service;
  activePlayer = player ?? createDefaultPlayer();
}

export function subscribeSpeech(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSpeechSnapshot(): SpeechSnapshot {
  return snapshot;
}

export function hasSpeechService(): boolean {
  return configured !== undefined;
}

export function stopSpeech(): void {
  token += 1;
  controller?.abort();
  controller = null;
  activePlayer.stop();
  if (snapshot.status !== 'idle' || snapshot.taskId !== null) emit({ ...IDLE });
}

export function stopSpeechScope(scope: string): void {
  if (snapshot.scope === scope) stopSpeech();
}

export function isSpeaking(snapshot: SpeechSnapshot, taskId: string): boolean {
  return (
    snapshot.taskId === taskId &&
    (snapshot.status === 'synthesizing' || snapshot.status === 'playing')
  );
}

/** 开始朗读；空白文本给出明确错误，不默默忽略。 */
export async function speakText(taskId: string, rawText: string): Promise<void> {
  const text = rawText.trim();
  const scope = scopeOf(taskId);
  const locale = documentLocale();
  if (text === '') {
    emit({
      taskId,
      scope,
      status: 'error',
      message: null,
      error: translate(locale, 'runtime.speech.empty'),
    });
    return;
  }
  stopSpeech();
  if (!configured) {
    emit({
      taskId,
      scope,
      status: 'error',
      message: null,
      error: translate(locale, 'runtime.speech.notConfigured'),
    });
    return;
  }
  const myToken = ++token;
  const chunks = splitSpeechText(text);
  const abort = new AbortController();
  controller = abort;
  const service = configured;
  try {
    for (let index = 0; index < chunks.length; index += 1) {
      if (myToken !== token) return;
      const progress =
        chunks.length > 1
          ? translate(locale, 'runtime.speech.progress', {
              index: index + 1,
              total: chunks.length,
            })
          : '';
      emit({
        taskId,
        scope,
        status: 'synthesizing',
        message: translate(locale, 'runtime.speech.synthesizing', { progress }),
        error: null,
      });
      const audio = await service.synthesize(
        { text: chunks[index]!, signal: abort.signal },
        locale,
      );
      if (myToken !== token) return;
      emit({
        taskId,
        scope,
        status: 'playing',
        message: translate(locale, 'runtime.speech.playing', { progress }),
        error: null,
      });
      await activePlayer.play(audio.bytes, audio.mediaType);
      if (myToken !== token) return;
    }
    if (myToken === token) {
      controller = null;
      emit({ ...IDLE });
    }
  } catch (error) {
    if (myToken !== token) return;
    const name = error instanceof Error ? error.name : '';
    const code = (error as { code?: string } | null)?.code;
    controller = null;
    if (name === 'AbortError' || name === 'CANCELLED' || code === 'CANCELLED') {
      emit({ ...IDLE });
      return;
    }
    emit({
      taskId,
      scope,
      status: 'error',
      message: null,
      error: error instanceof Error ? error.message : translate(locale, 'runtime.speech.failed'),
    });
  }
}

export function toggleSpeech(taskId: string, text: string): void {
  if (isSpeaking(snapshot, taskId)) {
    stopSpeech();
    return;
  }
  void speakText(taskId, text);
}

/** 设置页试听：走同一个播放通道，先停掉正在进行的朗读再播放试听片段。 */
export async function playAudioPreview(bytes: Uint8Array, mediaType: string): Promise<void> {
  stopSpeech();
  await activePlayer.play(bytes, mediaType);
}
