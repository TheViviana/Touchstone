import type { Link } from 'mdast';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { mathFromMarkdown } from 'mdast-util-math';
import { toString } from 'mdast-util-to-string';
import { gfm } from 'micromark-extension-gfm';
import { math } from 'micromark-extension-math';
import { visit } from 'unist-util-visit';
import { applyExtensions } from './transform';
import type { LinkRef, MarkdownDocument } from './types';

/**
 * 唯一的 Markdown 解析入口：CommonMark + GFM（表格、任务列表、脚注、删除线、自动链接）
 * + 数学公式 + 项目自定义方言。渲染与索引共用同一棵树，不落盘、不进入 frontmatter。
 */
export function parseMarkdownDocument(source: string): MarkdownDocument {
  const root = fromMarkdown(source, {
    extensions: [gfm(), math()],
    mdastExtensions: [gfmFromMarkdown(), mathFromMarkdown()],
  });
  const { outline, wikiLinks, tags } = applyExtensions(root);
  const links: LinkRef[] = [];
  visit(root, 'link', (node: Link) => {
    const data = node.data as { wiki?: unknown; tag?: unknown } | undefined;
    if (data?.wiki || data?.tag) return;
    if (!/^(https?:|mailto:)/i.test(node.url)) return;
    links.push({
      url: node.url,
      text: toString(node).trim(),
      line: node.position?.start.line ?? 1,
    });
  });
  return { root, outline, wikiLinks, tags, links };
}
