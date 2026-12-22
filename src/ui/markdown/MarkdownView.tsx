import { useMemo } from 'react';
import { parseMarkdownDocument, type MarkdownDocument } from '@kernel';
import {
  collectDefinitions,
  footnoteDefinitions,
  renderChildren,
  type RenderContext,
} from './render';

export interface MarkdownViewProps {
  source?: string;
  /** 已经解析过的文档；与 `source` 同时传入时优先使用，避免重复解析。 */
  document?: MarkdownDocument;
  onOpenWiki?: (target: string, heading: string | null) => void;
  onOpenTag?: (tag: string) => void;
  resolveAsset?: (path: string) => Promise<string | null>;
  className?: string;
}

export function MarkdownView({
  source = '',
  document,
  onOpenWiki,
  onOpenTag,
  resolveAsset,
  className,
}: MarkdownViewProps) {
  const doc = useMemo(() => document ?? parseMarkdownDocument(source), [document, source]);

  const analysis = useMemo(() => {
    const footnotes = footnoteDefinitions(doc.root.children);
    const numbers = new Map(footnotes.order.map((id, index) => [id, index + 1] as const));
    return {
      footnotes,
      definitions: collectDefinitions(doc.root.children),
      numbers,
    };
  }, [doc]);

  const ctx = useMemo<RenderContext>(
    () => ({
      onOpenWiki,
      onOpenTag,
      resolveAsset,
      definitions: analysis.definitions,
      footnoteNumbers: analysis.numbers,
    }),
    [analysis, onOpenWiki, onOpenTag, resolveAsset],
  );

  const body = doc.root.children.filter((node) => node.type !== 'footnoteDefinition');

  return (
    <article className={className ? `markdown-view ${className}` : 'markdown-view'}>
      {renderChildren(body, ctx, 'md')}
      {analysis.footnotes.order.length > 0 && (
        <section className="md-footnotes" aria-label="脚注">
          <ol>
            {analysis.footnotes.order.map((id) => {
              const definition = analysis.footnotes.definitions.get(id);
              if (!definition) return null;
              const encoded = encodeURIComponent(id);
              return (
                <li key={id} id={`fn-${encoded}`}>
                  {renderChildren(definition.children, ctx, `fn-${id}`)}
                  <a href={`#fnref-${encoded}`} className="md-fn-back" aria-label="返回正文">
                    ↩
                  </a>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </article>
  );
}

export default MarkdownView;
