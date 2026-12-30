import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n/locale-context';
import { highlightCode } from './highlight';

export interface CodeBlockProps {
  code: string;
  lang?: string;
}

/** 下载文件名：只接受安全语言标识，缺省或异常时退回 .txt。 */
export function codeDownloadName(lang?: string): string {
  const safe = lang?.trim().toLowerCase();
  return /^[a-z0-9+#.-]{1,16}$/.test(safe ?? '') ? `snippet.${safe}` : 'snippet.txt';
}

export function CodeBlock({ code, lang }: CodeBlockProps) {
  const t = useT();
  const [html, setHtml] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    setHtml(null);
    if (!lang) return;
    void highlightCode(code, lang).then((result) => {
      if (active) setHtml(result);
    });
    return () => {
      active = false;
    };
  }, [code, lang]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard?.writeText(code);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const download = () => {
    if (typeof URL.createObjectURL !== 'function') return;
    const url = URL.createObjectURL(new Blob([code], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = codeDownloadName(lang);
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="md-code">
      <div className="md-code__bar">
        <span className="md-code__lang">{lang || 'text'}</span>
        <div className="md-code__actions">
          <button type="button" className="md-code__copy" onClick={() => void copy()}>
            {copied ? t('content.markdown.code.copied') : t('common.copy')}
          </button>
          <button type="button" className="md-code__copy" onClick={download}>
            {t('content.markdown.code.download')}
          </button>
        </div>
      </div>
      <pre>
        {html === null ? (
          <code className={lang ? `language-${lang}` : undefined}>{code}</code>
        ) : (
          <code
            className={lang ? `language-${lang}` : undefined}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )}
      </pre>
    </div>
  );
}
