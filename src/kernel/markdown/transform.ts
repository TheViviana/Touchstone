import type { Blockquote, Heading, Link, Paragraph, PhrasingContent, Root } from 'mdast';
import { toString } from 'mdast-util-to-string';
import { visit } from 'unist-util-visit';
import { createSlugger } from './slug';
import type { CalloutInfo, OutlineItem, TagRef, WikiLinkData, WikiLinkRef } from './types';

type PhrasingParent = { children: PhrasingContent[] };

const WIKI = /!?\[\[([^[\]\n]+)\]\]/g;
const HIGHLIGHT = /==([^=\n]+?)==/g;
const INLINE_TAG = /(^|[\s(（【])#([\p{L}\p{N}_-][\p{L}\p{N}_/-]*)/gu;

const CALLOUT_LABEL: Record<CalloutInfo['type'], string> = {
  note: '说明',
  tip: '提示',
  important: '重要',
  warning: '注意',
  caution: '警告',
};

/**
 * 在文本节点内做替换，保留代码块/行内代码原样（它们不是 text 节点）。
 * `build` 返回节点数组，便于同时输出前导分隔符与链接。
 */
function replaceText(
  root: Root,
  pattern: RegExp,
  build: (match: RegExpExecArray, line: number) => PhrasingContent[],
): void {
  pattern.lastIndex = 0;
  visit(root, 'text', (node, index, parent) => {
    if (!parent || index === undefined || index === null) return;
    const value = node.value;
    if (!value) return;
    const parts: PhrasingContent[] = [];
    let last = 0;
    let match = pattern.exec(value);
    while (match) {
      if (match.index > last) {
        parts.push({ type: 'text', value: value.slice(last, match.index) });
      }
      parts.push(...build(match, node.position?.start.line ?? 1));
      last = match.index + match[0].length;
      if (match[0].length === 0) pattern.lastIndex += 1;
      match = pattern.exec(value);
    }
    if (parts.length === 0) return;
    if (last < value.length) parts.push({ type: 'text', value: value.slice(last) });
    (parent as PhrasingParent).children.splice(index, 1, ...parts);
    return index + parts.length;
  });
}

function parseWiki(inner: string): WikiLinkData | null {
  const [beforeAlias, aliasRaw] = inner.split('|');
  const targetPart = (beforeAlias ?? '').trim();
  if (!targetPart) return null;
  const [targetRaw, headingRaw] = targetPart.split('#');
  const target = (targetRaw ?? '').trim();
  const heading = (headingRaw ?? '').trim() || null;
  if (!target) return null;
  return { target, alias: (aliasRaw ?? '').trim() || null, heading, embed: false };
}

function applyWikiLinks(root: Root): void {
  replaceText(root, WIKI, (match) => {
    const raw = match[0];
    const parsed = parseWiki(match[1] ?? '');
    if (!parsed) return [{ type: 'text', value: raw }];
    const data: WikiLinkData = { ...parsed, embed: raw.startsWith('!') };
    const label = data.alias ?? (data.heading ? `${data.target}#${data.heading}` : data.target);
    const url = `touchstone://note/${encodeURIComponent(data.target)}${
      data.heading ? `#${encodeURIComponent(data.heading)}` : ''
    }`;
    const link: Link = {
      type: 'link',
      url,
      children: [{ type: 'text', value: label }],
      data: { wiki: data },
    };
    return data.embed ? [{ type: 'text', value: '📎 ' }, link] : [link];
  });
}

function applyHighlights(root: Root): void {
  replaceText(root, HIGHLIGHT, (match) => {
    const text = match[1] ?? '';
    if (!text.trim()) return [{ type: 'text', value: match[0] }];
    return [
      {
        type: 'strong',
        children: [{ type: 'text', value: text }],
        data: { mark: true },
      },
    ];
  });
}

function applyTags(root: Root, tags: TagRef[]): void {
  replaceText(root, INLINE_TAG, (match, nodeLine) => {
    const prefix = match[1] ?? '';
    const tag = match[2] ?? '';
    tags.push({ tag, line: nodeLine });
    const link: Link = {
      type: 'link',
      url: `touchstone://tag/${encodeURIComponent(tag)}`,
      children: [{ type: 'text', value: `#${tag}` }],
      data: { tag },
    };
    return prefix ? [{ type: 'text', value: prefix }, link] : [link];
  });
}

function applyCallouts(root: Root): void {
  visit(root, 'blockquote', (node: Blockquote) => {
    const first = node.children[0];
    if (!first || first.type !== 'paragraph') return;
    const paragraph = first as Paragraph;
    const lead = paragraph.children[0];
    if (!lead || lead.type !== 'text') return;
    const trimmed = lead.value.trim();
    const match = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*([^\n]*)(?:\n([\s\S]*))?$/i.exec(
      trimmed,
    );
    if (!match) return;
    const type = match[1]?.toLowerCase() as CalloutInfo['type'];
    const title = (match[2] ?? '').trim() || CALLOUT_LABEL[type];
    const rest = (match[3] ?? '').replace(/^\s+/, '');
    if (rest) {
      lead.value = rest;
    } else {
      paragraph.children.shift();
    }
    node.data = { ...node.data, callout: { type, title } satisfies CalloutInfo };
  });
}

function applyHeadingIds(root: Root, outline: OutlineItem[]): void {
  const slugger = createSlugger();
  visit(root, 'heading', (node: Heading) => {
    const text = toString(node).trim() || '未命名章节';
    const id = slugger(text);
    node.data = { ...node.data, id };
    outline.push({ id, text, depth: node.depth, line: node.position?.start.line ?? 1 });
  });
}

/** 自定义方言在 mdast 上的落地：双链、==高亮==、#标签、callout、标题锚点。 */
export function applyExtensions(root: Root): {
  outline: OutlineItem[];
  wikiLinks: WikiLinkRef[];
  tags: TagRef[];
} {
  const tags: TagRef[] = [];
  applyWikiLinks(root);
  applyHighlights(root);
  applyTags(root, tags);
  applyCallouts(root);
  const outline: OutlineItem[] = [];
  applyHeadingIds(root, outline);

  const wikiLinks: WikiLinkRef[] = [];
  visit(root, 'link', (node: Link) => {
    const data = node.data as { wiki?: WikiLinkData } | undefined;
    const wiki = data?.wiki;
    if (!wiki) return;
    wikiLinks.push({
      ...wiki,
      raw: `[[${wiki.target}${wiki.heading ? `#${wiki.heading}` : ''}]]`,
      line: node.position?.start.line ?? 1,
    });
  });

  return { outline, wikiLinks, tags };
}
