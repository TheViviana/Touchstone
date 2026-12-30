/** 单篇笔记的翻译会话状态：开始 / 取消 / 关闭，切换笔记自动清空。 */
import { isTouchstoneError, translate } from '@kernel';
import type { MessageKey } from '@kernel';
import type { TranslateSegment, TranslateService } from '@services';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import { useLocale } from '../i18n/locale-context';
import { loadTranslateSettings } from './translate-settings';

type TranslationStatus = 'streaming' | 'done' | 'error' | 'cancelled';

export interface TranslationState {
  readonly status: TranslationStatus;
  readonly segments: readonly TranslateSegment[];
  readonly progress: { readonly done: number; readonly total: number } | null;
  readonly error: string | null;
  readonly errorDetail?: string | null;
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
  const locale = useLocale();
  const localeRef = useRef(locale);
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
  localeRef.current = locale;

  // 切换笔记即清空译文并中止旧请求，避免把上一页的译文挂到新正文上。
  useEffect(() => {
    token.current += 1;
    serviceRef.current?.cancel();
    setState(null);
  }, [noteId]);

  const start = useCallback(() => {
    const activeLocale = localeRef.current;
    const activeService = serviceRef.current;
    if (!activeService) {
      noticeRef.current?.(translate(activeLocale, 'content.translate.notConnected'));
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
        locale: activeLocale,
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
            noticeRef.current?.(translate(localeRef.current, 'content.translate.saved'));
          },
          onCacheHit: (reused) => {
            if (token.current !== run) return;
            noticeRef.current?.(
              translate(localeRef.current, 'content.translate.cacheReused', { count: reused }),
            );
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
        const active = localeRef.current;
        const display = errorDisplay(
          error,
          (key: MessageKey) => translate(active, key),
          'content.translate.failed',
          active,
        );
        setState((previous) =>
          previous === null
            ? previous
            : {
                ...previous,
                status: cancelled ? 'cancelled' : 'error',
                error: cancelled ? null : display.message,
                errorDetail: cancelled ? null : (display.detail ?? null),
              },
        );
        if (!cancelled) noticeRef.current?.(display.message);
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
