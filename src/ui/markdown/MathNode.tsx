import { useEffect, useState } from 'react';

const MAX_CACHE_ENTRIES = 256;
const cache = new Map<string, string>();

/** 公式缓存按插入顺序淘汰最旧条目，避免长会话内存只增不减。 */
function remember(key: string, html: string) {
  cache.set(key, html);
  if (cache.size <= MAX_CACHE_ENTRIES) return;
  const oldest = cache.keys().next().value;
  if (oldest !== undefined) cache.delete(oldest);
}

export interface MathNodeProps {
  value: string;
  display?: boolean;
}

/**
 * KaTeX 按需加载：只有文档里真的出现公式时才下载解析器与字体样式，
 * 不进入首屏；渲染失败回退为可复制的 LaTeX 源码。
 */
export function MathNode({ value, display = false }: MathNodeProps) {
  const key = `${display ? 'block' : 'inline'}:${value}`;
  const [html, setHtml] = useState<string | null>(() => cache.get(key) ?? null);

  useEffect(() => {
    const cached = cache.get(key);
    if (cached) {
      setHtml(cached);
      return;
    }
    let active = true;
    void (async () => {
      await import('katex/dist/katex.min.css');
      const { default: katex } = await import('katex');
      const rendered = katex.renderToString(value, {
        displayMode: display,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
      });
      remember(key, rendered);
      if (active) setHtml(rendered);
    })();
    return () => {
      active = false;
    };
  }, [key, value, display]);

  if (html === null) {
    return <code className="md-math-fallback">{display ? `$$\n${value}\n$$` : `$${value}$`}</code>;
  }
  return (
    <span
      className={display ? 'md-math md-math--block' : 'md-math'}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
