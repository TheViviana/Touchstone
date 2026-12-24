import { IMAGE_SIZE_OPTIONS } from '@services';
import type { ImagePreview, ImageService } from '@services';
import { useEffect, useRef, useState } from 'react';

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
  const [prompt, setPrompt] = useState('');
  const [includeNote, setIncludeNote] = useState(false);
  const [alt, setAlt] = useState('');
  const [size, setSize] = useState('1024x1024');
  const [count, setCount] = useState(1);
  const [sizes, setSizes] = useState<readonly string[]>(IMAGE_SIZE_OPTIONS);
  const [status, setStatus] = useState<'idle' | 'generating' | 'ready' | 'saving' | 'error'>(
    'idle',
  );
  const [error, setError] = useState('');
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
  const finalPrompt = includeNote
    ? [prompt.trim(), context ? `参考笔记《${noteTitle || '未命名'}》节选：\n${context}` : '']
        .filter(Boolean)
        .join('\n\n')
    : prompt.trim();

  async function generate(): Promise<void> {
    if (!finalPrompt.trim()) {
      setError('请输入提示词');
      setStatus('error');
      return;
    }
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setStatus('generating');
    setError('');
    try {
      const outcome = await image.generate({
        prompt: finalPrompt,
        size,
        count,
        signal: controller.signal,
      });
      if (requestId !== requestRef.current || controller.signal.aborted) return;
      if (outcome.images.length === 0) throw new Error('服务未返回任何图片');
      const next: PreviewItem[] = [];
      for (const draft of outcome.images as ImagePreview[]) {
        const path = await image.save(draft);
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
      setError(cause instanceof Error ? cause.message : '生成失败');
      setStatus('error');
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
        .map((item) => image.markdown(item.path, alt.trim() || prompt.trim() || '生成配图'))
        .join('\n\n');
      onInsert(markdown);
      onNotice?.(`已保存 ${previews.length} 张配图到 attachments/ 并插入正文`);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存配图失败');
      setStatus('error');
    }
  }

  function discard(): void {
    setPreviews([]);
    setStatus('idle');
    setError('');
  }

  const busy = status === 'generating' || status === 'saving';

  return (
    <div
      className="image-gen-panel"
      role="dialog"
      aria-label="生成配图"
      data-testid="image-gen-panel"
    >
      <div className="image-gen-panel__head">
        <strong>生成配图</strong>
        <button
          type="button"
          className="button button--ghost"
          aria-label="关闭生成配图"
          onClick={onClose}
        >
          关闭
        </button>
      </div>
      <label className="settings-field">
        <span>提示词</span>
        <textarea
          className="input"
          rows={3}
          aria-label="配图提示词"
          data-testid="image-gen-prompt"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
        />
      </label>
      <label className="settings-field">
        <span>图片说明（替代文本，默认同提示词）</span>
        <input
          className="input"
          aria-label="配图替代文本"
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
        <span>参考当前笔记</span>
      </label>
      {includeNote ? (
        <p className="settings-hint" data-testid="image-gen-context">
          {context
            ? `将发送：标题《${noteTitle || '未命名'}》（${(noteTitle || '').length} 字）与正文前 ${context.length} 字（共 ${noteBody.trim().length} 字）；只发送以下内容：\n${context}`
            : `将只发送标题《${noteTitle || '未命名'}》，当前笔记正文为空。`}
        </p>
      ) : null}
      <div className="settings-form-grid">
        <label className="settings-field settings-field--narrow">
          <span>尺寸</span>
          <select
            className="input input--select"
            aria-label="配图尺寸"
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
          <span>数量</span>
          <select
            className="input input--select"
            aria-label="配图数量"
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
          {status === 'generating' ? '生成中…' : status === 'error' ? '重试生成' : '生成'}
        </button>
        {status === 'generating' ? (
          <button
            type="button"
            className="button button--ghost"
            data-testid="image-gen-cancel"
            onClick={cancel}
          >
            取消生成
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
              {status === 'saving' ? '保存中…' : '使用并插入'}
            </button>
            <button
              type="button"
              className="button button--ghost"
              data-testid="image-gen-discard"
              disabled={status === 'saving'}
              onClick={discard}
            >
              丢弃
            </button>
          </>
        ) : null}
      </div>
      <p className="settings-hint" data-testid="image-gen-status" role="status">
        {status === 'generating'
          ? '正在请求图像生成服务…'
          : status === 'ready'
            ? `已生成 ${previews.length} 张，确认后保存到 attachments/ 并插入光标处；丢弃不会写入正文。`
            : status === 'saving'
              ? '正在保存到 attachments/…'
              : status === 'error'
                ? `生成失败：${error}`
                : '生成结果先预览，不会自动写入正文。'}
      </p>
      {status === 'error' && error ? (
        <p className="error-banner" role="alert" data-testid="image-gen-error">
          {error}
        </p>
      ) : null}
      {previews.length > 0 ? (
        <div className="image-gen-panel__previews" data-testid="image-gen-previews">
          {previews.map((item) => (
            <figure key={item.id} className="image-gen-panel__figure">
              <img
                src={item.dataUrl}
                alt={alt.trim() || prompt.trim() || '生成配图预览'}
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
