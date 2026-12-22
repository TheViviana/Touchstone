import { createElement, Fragment, type ReactNode } from 'react';

const SAFE = new Set(['kbd', 'mark', 'sup', 'sub', 'b', 'i', 'code']);

interface Frame {
  tag: string;
  children: ReactNode[];
}

function parseTag(token: string): { closing: boolean; name: string; selfClosing: boolean } | null {
  const match = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>$/.exec(token);
  if (!match) return null;
  return {
    closing: match[1] === '/',
    name: (match[2] ?? '').toLowerCase(),
    selfClosing: /\/\s*$/.test(match[3] ?? ''),
  };
}

const DETAILS = /^<details[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>$/i;

/**
 * 不执行任意 HTML：只渲染白名单行内标签（kbd/mark/sup/sub/b/i/code）与 details/summary，
 * 其余标签原样按文本输出。这样既能兼容导入产物里的排版标记，又不会把脚本带进 WebView。
 */
export function renderSafeHtml(value: string): ReactNode {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const details = DETAILS.exec(trimmed);
  if (details) {
    return (
      <details>
        <summary>{renderSafeHtml(details[1] ?? '')}</summary>
        {renderSafeHtml(details[2] ?? '')}
      </details>
    );
  }

  const tokens = trimmed.split(/(<\/?[a-zA-Z][^>]*>)/g).filter((token) => token.length > 0);
  const root: ReactNode[] = [];
  const stack: Frame[] = [];
  let index = 0;

  for (const token of tokens) {
    if (!token.startsWith('<')) {
      (stack.at(-1)?.children ?? root).push(token);
      continue;
    }
    const tag = parseTag(token);
    if (!tag) return trimmed;
    if (tag.name === 'br') {
      (stack.at(-1)?.children ?? root).push(createElement('br', { key: `br-${index}` }));
      index += 1;
      continue;
    }
    if (!SAFE.has(tag.name)) return trimmed;
    if (tag.closing) {
      const frame = stack.pop();
      if (!frame || frame.tag !== tag.name) return trimmed;
      const element = createElement(frame.tag, { key: `${frame.tag}-${index}` }, ...frame.children);
      (stack.at(-1)?.children ?? root).push(element);
      index += 1;
      continue;
    }
    if (tag.selfClosing) {
      (stack.at(-1)?.children ?? root).push(
        createElement(tag.name, { key: `${tag.name}-${index}` }),
      );
      index += 1;
      continue;
    }
    stack.push({ tag: tag.name, children: [] });
  }

  if (stack.length > 0) return trimmed;
  return root.length === 1 ? root[0] : createElement(Fragment, null, ...root);
}
