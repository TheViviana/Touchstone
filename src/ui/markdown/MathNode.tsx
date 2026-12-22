import { useEffect, useState } from 'react';

const cache = new Map<string, string>();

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
      cache.set(key, rendered);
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
