/** 单篇笔记的翻译会话状态：开始 / 取消 / 关闭，切换笔记自动清空。 */
import { isTouchstoneError } from '@kernel';
import type { TranslateSegment, TranslateService } from '@services';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadTranslateSettings } from './translate-settings';

type TranslationStatus = 'streaming' | 'done' | 'error' | 'cancelled';

export interface TranslationState {
  readonly status: TranslationStatus;
  readonly segments: readonly TranslateSegment[];
  readonly progress: { readonly done: number; readonly total: number } | null;
  readonly error: string | null;
}

export interface UseTranslationArgs {
  readonly service?: TranslateService;
  readonly text: string;
  readonly noteId: string | null;
  readonly onNotice?: (message: string) => void;
  readonly onStarted?: () => void;
}

export interface TranslationControls {
  readonly state: TranslationState | null;
  start(): void;
  cancel(): void;
  dismiss(): void;
}

export function useTranslation({
  service,
  text,
  noteId,
  onNotice,
  onStarted,
}: UseTranslationArgs): TranslationControls {
  const [state, setState] = useState<TranslationState | null>(null);
  const token = useRef(0);
  const textRef = useRef(text);
  const noteIdRef = useRef(noteId);
  const serviceRef = useRef(service);
  const noticeRef = useRef(onNotice);
  const startedRef = useRef(onStarted);
  textRef.current = text;
  noteIdRef.current = noteId;
  serviceRef.current = service;
  noticeRef.current = onNotice;
  startedRef.current = onStarted;

  // 切换笔记即清空译文并中止旧请求，避免把上一页的译文挂到新正文上。
  useEffect(() => {
    token.current += 1;
    serviceRef.current?.cancel();
    setState(null);
  }, [noteId]);

  const start = useCallback(() => {
    const activeService = serviceRef.current;
    if (!activeService) {
      noticeRef.current?.('翻译服务未接入');
      return;
    }
    token.current += 1;
    const run = token.current;
    const settings = loadTranslateSettings();
    startedRef.current?.();
    setState({ status: 'streaming', segments: [], progress: { done: 0, total: 0 }, error: null });

    void activeService
      .start({
        text: textRef.current,
        mode: settings.mode,
        targetLang: settings.targetLang,
        noteId: noteIdRef.current ?? undefined,
        handlers: {
          onSegment: (segment) => {
            if (token.current !== run) return;
            setState((previous) =>
              previous === null
                ? previous
                : { ...previous, segments: [...previous.segments, segment] },
            );
          },
          onProgress: (progress) => {
            if (token.current !== run) return;
            setState((previous) => (previous === null ? previous : { ...previous, progress }));
          },
          onSaved: () => {
            if (token.current !== run) return;
            noticeRef.current?.('译文已保存');
          },
          onCacheHit: (reused) => {
            if (token.current !== run) return;
            noticeRef.current?.(`已复用 ${reused} 段缓存译文`);
          },
        },
      })
      .then(() => {
        if (token.current !== run) return;
        setState((previous) => (previous === null ? previous : { ...previous, status: 'done' }));
      })
      .catch((error: unknown) => {
        if (token.current !== run) return;
        const cancelled = isTouchstoneError(error) && error.code === 'CANCELLED';
        const message = error instanceof Error ? error.message : '翻译失败';
        setState((previous) =>
          previous === null
            ? previous
            : {
                ...previous,
                status: cancelled ? 'cancelled' : 'error',
                error: cancelled ? null : message,
              },
        );
        if (!cancelled) noticeRef.current?.(message);
      });
  }, []);

  const cancel = useCallback(() => {
    token.current += 1;
    serviceRef.current?.cancel();
    setState((previous) => (previous === null ? previous : { ...previous, status: 'cancelled' }));
  }, []);

  const dismiss = useCallback(() => {
    token.current += 1;
    serviceRef.current?.cancel();
    setState(null);
  }, []);

  return { state, start, cancel, dismiss };
}
