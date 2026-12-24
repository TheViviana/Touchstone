import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export interface MarkdownImageProps {
  src: string;
  alt?: string;
  title?: string;
  resolveAsset?: (path: string) => Promise<string | null>;
}

type ImageState = 'loading' | 'ready' | 'external' | 'missing';

const EXTERNAL = /^(?:https?:)?\/\//i;

function isWorkspacePath(path: string): boolean {
  const value = path.trim();
  return (
    value.length > 0 &&
    !value.startsWith('/') &&
    !value.startsWith('data:') &&
    !value.includes('\\') &&
    !value.includes('\0') &&
    !value.split('/').includes('..')
  );
}

export function MarkdownImage({ src, alt = '', title, resolveAsset }: MarkdownImageProps) {
  const [state, setState] = useState<ImageState>('loading');
  const [url, setUrl] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    let active = true;
    setUrl(null);
    if (src.startsWith('data:image/')) {
      setUrl(src);
      setState('ready');
      return;
    }
    if (EXTERNAL.test(src)) {
      setState('external');
      return;
    }
    if (!resolveAsset || !isWorkspacePath(src)) {
      setState('missing');
      return;
    }
    setState('loading');
    void resolveAsset(src).then((resolved) => {
      if (!active) return;
      if (resolved) {
        setUrl(resolved);
        setState('ready');
      } else {
        setState('missing');
      }
    });
    return () => {
      active = false;
    };
  }, [src, resolveAsset]);

  useEffect(() => {
    if (!zoomed) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoomed(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomed]);

  const label = alt || title || src;

  if (state === 'external') {
    return (
      <span className="md-image-external">
        <span className="md-image-external__label">外部图片：{label}</span>
        <button
          type="button"
          className="button"
          onClick={() => {
            setUrl(src);
            setState('ready');
          }}
        >
          加载
        </button>
      </span>
    );
  }

  if (state === 'missing') {
    return (
      <span className="md-image-missing" role="img" aria-label={label}>
        图片未找到：{src}
      </span>
    );
  }

  if (state === 'loading' || !url) {
    return <span className="md-image-loading">正在载入图片…</span>;
  }

  return (
    <span className="md-image">
      <button
        type="button"
        className="md-image__button"
        onClick={() => setZoomed(true)}
        aria-label={`查看图片：${label}`}
      >
        <img src={url} alt={alt} title={title} loading="lazy" />
      </button>
      {zoomed &&
        createPortal(
          <div className="md-lightbox" role="dialog" aria-modal="true" aria-label={label}>
            <button
              type="button"
              className="md-lightbox__close"
              onClick={() => setZoomed(false)}
              aria-label="关闭图片"
            >
              关闭
            </button>
            <img src={url} alt={alt} title={title} />
          </div>,
          document.body,
        )}
    </span>
  );
}
