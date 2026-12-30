import { Fragment, useMemo } from 'react';
import type { RootContent } from 'mdast';
import {
  parseMarkdownDocument,
  planTranslateParagraphs,
  type MarkdownDocument,
  type TranslateParagraph,
} from '@kernel';
import { useLocale, useT } from '../i18n/locale-context';
import { MarkdownErrorBoundary } from './MarkdownErrorBoundary';
import {
  collectDefinitions,
  footnoteDefinitions,
  renderChildren,
  type RenderContext,
} from './render';

/** 对照翻译的一段：按原段落序号挂到对应原文下方。 */
export interface MarkdownTranslationSegment {
  readonly index: number;
  readonly source: string;
  readonly text: string;
}

export interface MarkdownTranslation {
  readonly status: 'streaming' | 'done' | 'error' | 'cancelled';
  readonly segments: readonly MarkdownTranslationSegment[];
}

export interface MarkdownViewProps {
  source?: string;
  /** 已经解析过的文档；与 `source` 同时传入时优先使用，避免重复解析。 */
  document?: MarkdownDocument;
  onOpenWiki?: (target: string, heading: string | null) => void;
  onOpenTag?: (tag: string) => void;
  /** 外链用系统默认浏览器打开；未注入时退回原生锚点行为。 */
  onOpenExternal?: (url: string) => void;
  /** 回答中的引用编号点击回调（0 起始索引）。 */
  onCitation?: (index: number) => void;
  resolveAsset?: (path: string) => Promise<string | null>;
  /** 对照翻译：有值时按段落内联译文卡片，原文渲染结构不变。 */
  translation?: MarkdownTranslation | null;
  className?: string;
}

/**
 * 把顶层块按源段落的行范围分组：译文卡片插在每组最后一块之后，
 * 不拆散定义、脚注或列表等跨段结构。
 */
function groupBlocks(
  nodes: readonly RootContent[],
  spans: readonly TranslateParagraph[],
): Array<{ span: TranslateParagraph; nodes: RootContent[] }> {
  const groups = spans.map((span) => ({ span, nodes: [] as RootContent[] }));
  let cursor = 0;
  for (const node of nodes) {
    const line = node.position?.start.line;
    if (typeof line === 'number') {
      const found = spans.findIndex((span) => line >= span.startLine && line <= span.endLine);
      if (found >= 0) cursor = found;
    }
    groups[cursor]?.nodes.push(node);
  }
  return groups;
}

function MarkdownViewInner({
  source = '',
  document,
  onOpenWiki,
  onOpenTag,
  onOpenExternal,
  onCitation,
  resolveAsset,
  translation = null,
  className,
}: MarkdownViewProps) {
  const t = useT();
  const locale = useLocale();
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
      onOpenExternal,
      onCitation,
      resolveAsset,
      definitions: analysis.definitions,
      footnoteNumbers: analysis.numbers,
      locale,
    }),
    [analysis, onOpenWiki, onOpenTag, onOpenExternal, onCitation, resolveAsset, locale],
  );

  const body = doc.root.children.filter((node) => node.type !== 'footnoteDefinition');
  // 分段只跟「是否开启翻译 + 源文本」有关：流式回填每段都会换 translation 对象，
  // 不能把它放进依赖里，否则每来一段都要对整篇重跑一次分段与分组。
  const translating = translation !== null;
  const spans = useMemo(
    () => (translating ? planTranslateParagraphs(source) : []),
    [translating, source],
  );
  const pairs = useMemo(() => {
    const map = new Map<number, MarkdownTranslationSegment[]>();
    for (const segment of translation?.segments ?? []) {
      const list = map.get(segment.index);
      if (list === undefined) map.set(segment.index, [segment]);
      else list.push(segment);
    }
    return map;
  }, [translation?.segments]);
  const groups = translating && spans.length > 0 ? groupBlocks(body, spans) : null;

  return (
    <article className={className ? `markdown-view ${className}` : 'markdown-view'}>
      {groups === null
        ? renderChildren(body, ctx, 'md')
        : groups.map((group, index) => {
            const translated = pairs.get(group.span.index) ?? [];
            return (
              <Fragment key={`paragraph-${group.span.index}`}>
                {renderChildren(group.nodes, ctx, `p-${index}`)}
                {translated.length > 0 && (
                  <div
                    className="md-translation"
                    role="note"
                    aria-label={t('content.markdown.translationLabel')}
                  >
                    {translated.map((segment, segmentIndex) => (
                      <p key={`${group.span.index}-${segmentIndex}`}>{segment.text}</p>
                    ))}
                  </div>
                )}
              </Fragment>
            );
          })}
      {analysis.footnotes.order.length > 0 && (
        <section className="md-footnotes" aria-label={t('content.markdown.footnotesLabel')}>
          <ol>
            {analysis.footnotes.order.map((id) => {
              const definition = analysis.footnotes.definitions.get(id);
              if (!definition) return null;
              const encoded = encodeURIComponent(id);
              return (
                <li key={id} id={`fn-${encoded}`}>
                  {renderChildren(definition.children, ctx, `fn-${id}`)}
                  <a
                    href={`#fnref-${encoded}`}
                    className="md-fn-back"
                    aria-label={t('content.markdown.backToBody')}
                  >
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

/**
 * 对外入口：错误边界包在解析之前，Markdown 结构异常与渲染异常都能退回纯文本；
 * 内部组件保持 Hook 顺序不变，翻译与阅读两条链路共用同一兜底。
 */
export function MarkdownView(props: MarkdownViewProps) {
  return (
    <MarkdownErrorBoundary source={props.source ?? ''}>
      <MarkdownViewInner {...props} />
    </MarkdownErrorBoundary>
  );
}
