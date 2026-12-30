import { TouchstoneError } from '@kernel';
import type { RemovedBlock } from '@kernel';
import type { ImportAsset, Importer } from '@ports';
import { parseHTML } from 'linkedom';
import { assetName, decodeDataUri, isAbsoluteUrl, resolveImageSource } from './assets';
import { countDom } from './dom-count';
import type { ConvertIssues } from './html-table';
import { htmlToMarkdown } from './markdown-convert';

export const HTML_PARSER = { id: 'html', version: '1.0.0' } as const;

const REMOVED = 'script, style, nav, footer';
const REMOVED_REASON = '脚本/样式/导航/页脚等非正文元素';
const ROOTS = ['article', 'main', '[role="main"]'] as const;

function fallbackTitle(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/**
 * linkedom 只对完整文档稳定；缺少 `<html>` 的片段按 head/body 抽出后补齐骨架，
 * 避免 `<body>`/`<main>` 作为根节点时内容被吞。
 */
function normalizeDocument(raw: string): string {
  if (/<html[\s>]/i.test(raw)) return raw;
  const head = /<head[^>]*>([\s\S]*?)<\/head>/i.exec(raw)?.[1] ?? '';
  const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(raw)?.[1] ?? raw;
  return `<html><head>${head}</head><body>${body}</body></html>`;
}

function selectRoot(document: Document): Element | null {
  for (const selector of ROOTS) {
    const found = document.querySelector(selector);
    if (found) return found;
  }
  return document.body;
}

/** 相对链接按 `<base href>` 优先、否则按原文所在目录解析为绝对 URL。 */
function baseUrl(document: Document, originalPath: string): string {
  const declared = document.querySelector('base')?.getAttribute('href')?.trim();
  if (declared) return declared;
  const normalized = originalPath.replaceAll('\\', '/');
  const directory = normalized.slice(0, normalized.lastIndexOf('/') + 1);
  return `file://${encodeURI(directory)}`;
}

function absolutizeLinks(root: Element, base: string): void {
  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href')?.trim() ?? '';
    if (!href || href.startsWith('#') || isAbsoluteUrl(href)) continue;
    try {
      anchor.setAttribute('href', new URL(href, base).href);
    } catch {
      // 无法解析的相对链接保留原样，不阻断导入。
    }
  }
}

/**
 * 图片真实地址按 `src` → `data-src` → `data-original` → `srcset` → `<picture><source>` 解析；
 * 内联图片落为资产，工作区外无法读取的相对图片保留原引用并告警，
 * 绝对 URL 图片保持原样（不下载）。
 */
function extractImages(root: Element, assets: ImportAsset[], warnings: string[]): void {
  for (const image of root.querySelectorAll('img')) {
    const resolved = resolveImageSource(image);
    if (resolved === '') {
      warnings.push('图片缺少可用地址，已保留原引用');
      continue;
    }
    if (image.getAttribute('src')?.trim() !== resolved) image.setAttribute('src', resolved);
    if (resolved.startsWith('data:')) {
      const decoded = decodeDataUri(resolved);
      if (!decoded) {
        warnings.push('内联图片无法解码，已保留原引用');
        continue;
      }
      const name = assetName(assets.length + 1, '', decoded.mediaType);
      assets.push({ name, bytes: decoded.bytes, mediaType: decoded.mediaType });
      image.setAttribute('src', name);
      continue;
    }
    if (isAbsoluteUrl(resolved)) continue;
    warnings.push(`相对路径图片无法读取，已保留引用：${resolved}`);
  }
}

function titleOf(document: Document, root: Element): string {
  const heading = root.querySelector('h1') ?? root.querySelector('h2');
  return heading?.textContent?.trim() || document.title?.trim() || '';
}

/**
 * 删除前先记账：原文里找得到这段标签就记真实偏移，找不到记 0-0 并在理由里标明未定位，
 * 不假装有精确偏移。
 */
function collectRemoved(nodes: Element[], raw: string): RemovedBlock[] {
  return nodes.map((node) => {
    const markup = node.outerHTML;
    const start = raw.indexOf(markup);
    const text = node.textContent?.trim() ?? '';
    return {
      kind: node.tagName.toLowerCase(),
      text: text === '' ? markup : text,
      sourceOffset: start === -1 ? [0, 0] : [start, start + markup.length],
      reason: start === -1 ? `${REMOVED_REASON}（原文未定位）` : REMOVED_REASON,
      confirmed: false,
    };
  });
}

export function createHtmlImporter(deps: {
  readText: (path: string) => Promise<string>;
}): Importer {
  return {
    kind: 'html',

    supports(path) {
      return /\.html?$/i.test(path);
    },

    async import(input) {
      let raw: string;
      try {
        raw = await deps.readText(input.path);
      } catch (error) {
        throw new TouchstoneError('IMPORT_PARSE_FAILED', `Failed to read HTML: ${input.path}`, {
          cause: error,
        });
      }
      if (!raw.trim()) {
        throw new TouchstoneError('IMPORT_NO_TEXT', `HTML content is empty: ${input.path}`);
      }

      const { document } = parseHTML(normalizeDocument(raw));
      const dropped = [...document.querySelectorAll(REMOVED)];
      const removedBlocks = collectRemoved(dropped, raw);
      for (const node of dropped) node.remove();
      const root = selectRoot(document);
      if (!root) {
        throw new TouchstoneError(
          'IMPORT_NO_TEXT',
          `HTML has no extractable content: ${input.path}`,
        );
      }

      absolutizeLinks(root, baseUrl(document, input.originalPath || input.path));
      const assets: ImportAsset[] = [];
      const warnings: string[] = [];
      extractImages(root, assets, warnings);
      const issues: ConvertIssues = { warnings, limitations: [] };

      const markdown = htmlToMarkdown(root.innerHTML, issues);
      if (!markdown) {
        throw new TouchstoneError(
          'IMPORT_NO_TEXT',
          `HTML has no extractable content: ${input.path}`,
        );
      }

      return {
        title: titleOf(document, root) || fallbackTitle(input.originalPath || input.path),
        markdown: `${markdown}\n`,
        source: countDom(root),
        assets,
        warnings,
        removedBlocks,
        unmeasured: [{ metric: 'footnotes', reason: 'absent' }],
        limitations: issues.limitations,
        parser: { ...HTML_PARSER },
      };
    },
  };
}
