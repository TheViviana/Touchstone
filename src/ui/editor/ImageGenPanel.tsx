import { IMAGE_SIZE_OPTIONS } from '@services';
import type { ImagePreview, ImageService } from '@services';
import type { MessageKey } from '@kernel';
import { useEffect, useRef, useState } from 'react';
import { errorDisplay, type ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';

export interface ImageGenPanelProps {
  image: ImageService;
  noteTitle: string;
  noteBody: string;
  /** 用户确认后把图片保存到 attachments/ 并插入正文。 */
  onInsert(markdown: string): void;
  onNotice?(message: string): void;
  onClose(): void;
}

interface PreviewItem {
  id: string;
  path: string;
  dataUrl: string;
}

function toDataUrl(bytes: Uint8Array, mediaType: string): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1)
    binary += String.fromCharCode(bytes[index]!);
  return `data:${mediaType};base64,${btoa(binary)}`;
}

/** 参考当前笔记时最多发送的正文字数（明确展示给用户）。 */
const CONTEXT_CHAR_LIMIT = 1500;

/** 生成配图面板：输入提示词 → 预览 → 确认落盘并插入正文；丢弃/取消不写正文。 */
export function ImageGenPanel({
  image,
  noteTitle,
  noteBody,
  onInsert,
  onNotice,
  onClose,
}: ImageGenPanelProps) {
  const t = useT();
  const locale = useLocale();
  const [prompt, setPrompt] = useState('');
  const [includeNote, setIncludeNote] = useState(false);
  const [alt, setAlt] = useState('');
  const [size, setSize] = useState('1024x1024');
  const [count, setCount] = useState(1);
  const [sizes, setSizes] = useState<readonly string[]>(IMAGE_SIZE_OPTIONS);
  const [status, setStatus] = useState<'idle' | 'generating' | 'ready' | 'saving' | 'error'>(
    'idle',
  );
  const [error, setError] = useState<ErrorDisplay | null>(null);
  const [previews, setPreviews] = useState<PreviewItem[]>([]);
  const controllerRef = useRef<AbortController | null>(null);
  const requestRef = useRef(0);

  useEffect(() => {
    let alive = true;
    void image
      .defaults()
      .then((defaults) => {
        if (!alive) return;
        setSize((current) => (defaults.sizes.includes(current) ? current : defaults.size));
        setCount(defaults.count);
        setSizes(defaults.sizes);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [image]);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  const context = noteBody.trim().slice(0, CONTEXT_CHAR_LIMIT);
  const title = noteTitle || t('content.imageGen.unnamed');
  const finalPrompt = includeNote
    ? [prompt.trim(), context ? t('content.imageGen.contextPrompt', { title, context }) : '']
        .filter(Boolean)
        .join('\n\n')
    : prompt.trim();

  function fail(cause: unknown, fallback: MessageKey): void {
    setError(errorDisplay(cause, t, fallback, locale));
    setStatus('error');
  }

  async function generate(): Promise<void> {
    if (!finalPrompt.trim()) {
      setError({ message: t('content.imageGen.errorPromptRequired') });
      setStatus('error');
      return;
    }
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setStatus('generating');
    setError(null);
    try {
      const outcome = await image.generate(
        {
          prompt: finalPrompt,
          size,
          count,
          signal: controller.signal,
        },
        locale,
      );
      if (requestId !== requestRef.current || controller.signal.aborted) return;
      if (outcome.images.length === 0) {
        setError({ message: t('content.imageGen.errorNoImages') });
        setStatus('error');
        return;
      }
      const next: PreviewItem[] = [];
      for (const draft of outcome.images as ImagePreview[]) {
        const path = await image.save(draft, locale);
        if (requestId !== requestRef.current || controller.signal.aborted) return;
        next.push({ id: draft.id, path, dataUrl: toDataUrl(draft.bytes, draft.mediaType) });
      }
      setPreviews(next);
      setStatus('ready');
    } catch (cause) {
      if (requestId !== requestRef.current) return;
      if (controller.signal.aborted) {
        setStatus('idle');
        return;
      }
      fail(cause, 'content.imageGen.errorGenerateFailed');
    }
  }

  function cancel(): void {
    requestRef.current += 1;
    controllerRef.current?.abort();
    setStatus('idle');
  }

  function confirm(): void {
    if (previews.length === 0) return;
    setStatus('saving');
    try {
      const markdown = previews
        .map((item) =>
          image.markdown(
            item.path,
            alt.trim() || prompt.trim() || t('content.imageGen.defaultAlt'),
            locale,
          ),
        )
        .join('\n\n');
      onInsert(markdown);
      onNotice?.(t('content.imageGen.noticeSaved', { count: previews.length }));
      onClose();
    } catch (cause) {
      fail(cause, 'content.imageGen.errorSaveFailed');
    }
  }

  function discard(): void {
    setPreviews([]);
    setStatus('idle');
    setError(null);
  }

  const busy = status === 'generating' || status === 'saving';

  return (
    <div
      className="image-gen-panel"
      role="dialog"
      aria-label={t('content.imageGen.title')}
      data-testid="image-gen-panel"
    >
      <div className="image-gen-panel__head">
        <strong>{t('content.imageGen.title')}</strong>
        <button
          type="button"
          className="button button--ghost"
          aria-label={t('content.imageGen.closeAria')}
          onClick={onClose}
        >
          {t('common.close')}
        </button>
      </div>
      <label className="settings-field">
        <span>{t('content.imageGen.promptLabel')}</span>
        <textarea
          className="input"
          rows={3}
          aria-label={t('content.imageGen.promptAria')}
          data-testid="image-gen-prompt"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
        />
      </label>
      <label className="settings-field">
        <span>{t('content.imageGen.altLabel')}</span>
        <input
          className="input"
          aria-label={t('content.imageGen.altAria')}
          data-testid="image-gen-alt"
          value={alt}
          onChange={(event) => setAlt(event.target.value)}
        />
      </label>
      <label className="settings-radio">
        <input
          type="checkbox"
          data-testid="image-gen-include-note"
          checked={includeNote}
          onChange={(event) => setIncludeNote(event.target.checked)}
        />
        <span>{t('content.imageGen.includeNote')}</span>
      </label>
      {includeNote ? (
        <p className="settings-hint" data-testid="image-gen-context">
          {context
            ? t('content.imageGen.contextWithBody', {
                title,
                titleLength: noteTitle.length,
                contextLength: context.length,
                bodyLength: noteBody.trim().length,
                context,
              })
            : t('content.imageGen.contextTitleOnly', { title })}
        </p>
      ) : null}
      <div className="settings-form-grid">
        <label className="settings-field settings-field--narrow">
          <span>{t('content.imageGen.sizeLabel')}</span>
          <select
            className="input input--select"
            aria-label={t('content.imageGen.sizeAria')}
            data-testid="image-gen-size"
            value={size}
            disabled={busy}
            onChange={(event) => setSize(event.target.value)}
          >
            {sizes.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="settings-field settings-field--narrow">
          <span>{t('content.imageGen.countLabel')}</span>
          <select
            className="input input--select"
            aria-label={t('content.imageGen.countAria')}
            data-testid="image-gen-count"
            value={count}
            disabled={busy}
            onChange={(event) => setCount(Number(event.target.value))}
          >
            {[1, 2, 3, 4].map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="settings-inline-actions">
        <button
          type="button"
          className="button button--accent"
          data-testid="image-gen-generate"
          disabled={busy}
          onClick={() => void generate()}
        >
          {status === 'generating'
            ? t('content.imageGen.generating')
            : status === 'error'
              ? t('content.imageGen.retry')
              : t('content.imageGen.generate')}
        </button>
        {status === 'generating' ? (
          <button
            type="button"
            className="button button--ghost"
            data-testid="image-gen-cancel"
            onClick={cancel}
          >
            {t('content.imageGen.cancel')}
          </button>
        ) : null}
        {previews.length > 0 ? (
          <>
            <button
              type="button"
              className="button button--accent"
              data-testid="image-gen-confirm"
              disabled={status === 'saving'}
              onClick={confirm}
            >
              {status === 'saving' ? t('content.imageGen.saving') : t('content.imageGen.confirm')}
            </button>
            <button
              type="button"
              className="button button--ghost"
              data-testid="image-gen-discard"
              disabled={status === 'saving'}
              onClick={discard}
            >
              {t('content.imageGen.discard')}
            </button>
          </>
        ) : null}
      </div>
      <p className="settings-hint" data-testid="image-gen-status" role="status">
        {status === 'generating'
          ? t('content.imageGen.statusGenerating')
          : status === 'ready'
            ? t('content.imageGen.statusReady', { count: previews.length })
            : status === 'saving'
              ? t('content.imageGen.statusSaving')
              : status === 'error' && error
                ? t('content.imageGen.statusError', { message: error.message })
                : t('content.imageGen.statusIdle')}
      </p>
      {status === 'error' && error ? (
        <ErrorBanner
          message={error.message}
          {...(error.code ? { code: error.code } : {})}
          {...(error.detail ? { detail: error.detail } : {})}
          testId="image-gen-error"
        />
      ) : null}
      {previews.length > 0 ? (
        <div className="image-gen-panel__previews" data-testid="image-gen-previews">
          {previews.map((item) => (
            <figure key={item.id} className="image-gen-panel__figure">
              <img
                src={item.dataUrl}
                alt={alt.trim() || prompt.trim() || t('content.imageGen.previewAlt')}
                data-testid="image-gen-preview"
              />
              <figcaption className="settings-hint">{item.path}</figcaption>
            </figure>
          ))}
        </div>
      ) : null}
    </div>
  );
}
