import type {
  Definition,
  FootnoteDefinition,
  Image,
  ImageReference,
  Link,
  LinkReference,
  List,
  ListItem,
  Nodes,
  RootContent,
  Table,
  TableRow,
} from 'mdast';
import { Fragment, type ReactNode } from 'react';
import { DEFAULT_LOCALE, translate } from '@kernel';
import type { Locale, MessageKey, WikiLinkData } from '@kernel';
import { CodeBlock } from './CodeBlock';
import { renderSafeHtml } from './html';
import { MarkdownImage } from './MarkdownImage';
import { MathNode } from './MathNode';

export interface RenderContext {
  onOpenWiki?: (target: string, heading: string | null) => void;
  onOpenTag?: (tag: string) => void;
  /** 外链交给系统默认浏览器打开（桌面端由组合根注入）；未注入时保留原生锚点。 */
  onOpenExternal?: (url: string) => void;
  /** 回答里的 `[n]` 引用编号点击后定位右侧引用列表。 */
  onCitation?: (index: number) => void;
  resolveAsset?: (path: string) => Promise<string | null>;
  definitions: Map<string, Definition>;
  footnoteNumbers: Map<string, number>;
  locale?: Locale;
}

function tr(
  ctx: RenderContext,
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>,
): string {
  return translate(ctx.locale ?? DEFAULT_LOCALE, key, params);
}

function alignStyle(align: 'left' | 'right' | 'center' | null | undefined) {
  return align ? { textAlign: align } : undefined;
}

function renderListItems(list: List, ctx: RenderContext, key: string): ReactNode {
  return list.children.map((item, index) =>
    renderListItem(item, list.spread, ctx, `${key}-${index}`),
  );
}

function renderListItem(
  item: ListItem,
  spread: boolean | null | undefined,
  ctx: RenderContext,
  key: string,
): ReactNode {
  const checked = item.checked;
  const task = checked === true || checked === false;
  const children = item.children.map((child, index) => {
    if (child.type === 'paragraph' && !spread) {
      return (
        <Fragment key={`${key}-${index}`}>
          {renderChildren(child.children, ctx, `${key}-${index}`)}
        </Fragment>
      );
    }
    return renderNode(child, ctx, `${key}-${index}`);
  });
  return (
    <li key={key} className={task ? 'md-task-item' : undefined}>
      {task && (
        <input
          type="checkbox"
          checked={checked}
          readOnly
          tabIndex={-1}
          aria-label={
            checked ? tr(ctx, 'content.markdown.taskDone') : tr(ctx, 'content.markdown.taskTodo')
          }
        />
      )}
      {children}
    </li>
  );
}

function renderTable(table: Table, ctx: RenderContext, key: string): ReactNode {
  const [head, ...rows] = table.children;
  return (
    <div className="md-table-wrap" key={key}>
      <table>
        {head && <thead>{renderTableRow(head, table, ctx, `${key}-head`, 'th')}</thead>}
        <tbody>
          {rows.map((row, index) => renderTableRow(row, table, ctx, `${key}-${index}`, 'td'))}
        </tbody>
      </table>
    </div>
  );
}

function renderTableRow(
  row: TableRow,
  table: Table,
  ctx: RenderContext,
  key: string,
  cell: 'th' | 'td',
): ReactNode {
  const Cell = cell;
  return (
    <tr key={key}>
      {row.children.map((item, index) => (
        <Cell key={`${key}-${index}`} style={alignStyle(table.align?.[index])}>
          {renderChildren(item.children, ctx, `${key}-${index}`)}
        </Cell>
      ))}
    </tr>
  );
}

function renderLink(node: Link | LinkReference, ctx: RenderContext, key: string): ReactNode {
  const data = (node.data ?? {}) as Record<string, unknown>;
  const wiki = data.wiki as WikiLinkData | undefined;
  if (wiki) {
    return (
      <button
        key={key}
        type="button"
        className="md-wiki"
        onClick={() => ctx.onOpenWiki?.(wiki.target, wiki.heading)}
      >
        {renderChildren(node.children, ctx, key)}
      </button>
    );
  }
  const tag = data.tag as string | undefined;
  if (tag) {
    return (
      <button key={key} type="button" className="md-tag" onClick={() => ctx.onOpenTag?.(tag)}>
        {renderChildren(node.children, ctx, key)}
      </button>
    );
  }
  const url = node.type === 'link' ? node.url : ctx.definitions.get(node.identifier)?.url;
  if (url && /^citation:(\d+)$/i.test(url)) {
    const index = Number(url.slice('citation:'.length));
    return (
      <button
        key={key}
        type="button"
        className="citation-inline-badge"
        data-testid="citation-inline"
        aria-label={tr(ctx, 'content.markdown.citationView', { index })}
        onClick={() => ctx.onCitation?.(index - 1)}
      >
        {index}
      </button>
    );
  }
  if (url && /^(https?:|mailto:)/i.test(url)) {
    return (
      <a
        key={key}
        href={url}
        target="_blank"
        rel="noreferrer"
        onClick={(event) => {
          if (!ctx.onOpenExternal) return;
          event.preventDefault();
          ctx.onOpenExternal(url);
        }}
      >
        {renderChildren(node.children, ctx, key)}
      </a>
    );
  }
  return <span key={key}>{renderChildren(node.children, ctx, key)}</span>;
}

function renderImage(node: Image | ImageReference, ctx: RenderContext, key: string): ReactNode {
  const source =
    node.type === 'image' ? node.url : (ctx.definitions.get(node.identifier)?.url ?? '');
  const title = node.type === 'image' ? node.title : ctx.definitions.get(node.identifier)?.title;
  return (
    <MarkdownImage
      key={key}
      src={source}
      alt={node.alt ?? ''}
      title={title ?? undefined}
      resolveAsset={ctx.resolveAsset}
    />
  );
}

function renderNode(node: Nodes, ctx: RenderContext, key: string): ReactNode {
  switch (node.type) {
    case 'text':
      return node.value;
    case 'paragraph':
      return <p key={key}>{renderChildren(node.children, ctx, key)}</p>;
    case 'heading': {
      const Tag = `h${node.depth}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      const data = (node.data ?? {}) as Record<string, unknown>;
      const id = typeof data.id === 'string' ? data.id : undefined;
      return (
        <Tag key={key} id={id} data-heading-id={id}>
          {renderChildren(node.children, ctx, key)}
        </Tag>
      );
    }
    case 'strong':
      return (node.data as Record<string, unknown> | undefined)?.mark === true ? (
        <mark key={key}>{renderChildren(node.children, ctx, key)}</mark>
      ) : (
        <strong key={key}>{renderChildren(node.children, ctx, key)}</strong>
      );
    case 'emphasis':
      return <em key={key}>{renderChildren(node.children, ctx, key)}</em>;
    case 'delete':
      return <del key={key}>{renderChildren(node.children, ctx, key)}</del>;
    case 'inlineCode':
      return <code key={key}>{node.value}</code>;
    case 'code':
      return <CodeBlock key={key} code={node.value} lang={node.lang ?? undefined} />;
    case 'blockquote': {
      const callout = (node.data as Record<string, unknown> | undefined)?.callout as
        { type: string; title: string } | undefined;
      if (callout) {
        return (
          <aside key={key} className={`md-callout md-callout--${callout.type}`} role="note">
            <p className="md-callout__title">{callout.title}</p>
            {renderChildren(node.children, ctx, key)}
          </aside>
        );
      }
      return <blockquote key={key}>{renderChildren(node.children, ctx, key)}</blockquote>;
    }
    case 'list': {
      const Tag = node.ordered ? 'ol' : 'ul';
      return (
        <Tag key={key} start={node.ordered && node.start ? node.start : undefined}>
          {renderListItems(node, ctx, key)}
        </Tag>
      );
    }
    case 'listItem':
      return renderListItem(node, false, ctx, key);
    case 'table':
      return renderTable(node, ctx, key);
    case 'tableRow':
      return <tr key={key}>{renderChildren(node.children, ctx, key)}</tr>;
    case 'tableCell':
      return <td key={key}>{renderChildren(node.children, ctx, key)}</td>;
    case 'thematicBreak':
      return <hr key={key} />;
    case 'break':
      return <br key={key} />;
    case 'link':
    case 'linkReference':
      return renderLink(node, ctx, key);
    case 'image':
    case 'imageReference':
      return renderImage(node, ctx, key);
    case 'footnoteReference': {
      const number = ctx.footnoteNumbers.get(node.identifier) ?? 1;
      return (
        <sup key={key} className="md-fn-ref">
          <a
            href={`#fn-${encodeURIComponent(node.identifier)}`}
            id={`fnref-${encodeURIComponent(node.identifier)}`}
          >
            {number}
          </a>
        </sup>
      );
    }
    case 'definition':
    case 'footnoteDefinition':
      return null;
    case 'html':
      return <Fragment key={key}>{renderSafeHtml(node.value)}</Fragment>;
    case 'inlineMath':
      return <MathNode key={key} value={node.value} />;
    case 'math':
      return <MathNode key={key} value={node.value} display />;
    default:
      if ('children' in node) {
        return <Fragment key={key}>{renderChildren(node.children, ctx, key)}</Fragment>;
      }
      return null;
  }
}

/**
 * micromark 会把 `<kbd>`、文本、`</kbd>` 拆成三个节点；先合并相邻的 text/html 片段，
 * 白名单解析器才能看到完整标签对。纯文本片段不受影响。
 */
function mergeHtmlRuns(nodes: readonly Nodes[]): Nodes[] {
  const merged: Nodes[] = [];
  let run: Nodes[] = [];
  const flush = () => {
    if (run.length === 0) return;
    if (run.some((node) => node.type === 'html')) {
      const value = run
        .map((node) => (node.type === 'text' || node.type === 'html' ? node.value : ''))
        .join('');
      if (value) merged.push({ type: 'html', value } as Nodes);
    } else {
      merged.push(...run);
    }
    run = [];
  };
  for (const node of nodes) {
    if (node.type === 'text' || node.type === 'html') {
      run.push(node);
    } else {
      flush();
      merged.push(node);
    }
  }
  flush();
  return merged;
}

export function renderChildren(
  nodes: readonly Nodes[] | readonly RootContent[],
  ctx: RenderContext,
  keyPrefix: string,
): ReactNode[] {
  return mergeHtmlRuns(nodes).map((node, index) => renderNode(node, ctx, `${keyPrefix}-${index}`));
}

export function footnoteDefinitions(root: RootContent[]): {
  order: string[];
  definitions: Map<string, FootnoteDefinition>;
} {
  const definitions = new Map<string, FootnoteDefinition>();
  const order: string[] = [];
  const visit = (nodes: readonly Nodes[]) => {
    for (const node of nodes) {
      if (node.type === 'footnoteDefinition') {
        definitions.set(node.identifier, node);
        continue;
      }
      if (node.type === 'footnoteReference') {
        if (!order.includes(node.identifier)) order.push(node.identifier);
        continue;
      }
      if ('children' in node) visit(node.children);
    }
  };
  visit(root);
  return { order, definitions };
}

export function collectDefinitions(root: RootContent[]): Map<string, Definition> {
  const definitions = new Map<string, Definition>();
  const visit = (nodes: readonly Nodes[]) => {
    for (const node of nodes) {
      if (node.type === 'definition') {
        definitions.set(node.identifier, node as Definition);
        continue;
      }
      if ('children' in node) visit(node.children);
    }
  };
  visit(root);
  return definitions;
}
