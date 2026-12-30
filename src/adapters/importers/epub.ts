import { TouchstoneError, addCounts, zeroCounts } from '@kernel';
import type { ImportAsset, Importer } from '@ports';
import {
  assetName,
  decodeDataUri,
  isAbsoluteUrl,
  mediaTypeOfPath,
  resolveImageSource,
} from './assets';
import { countDom } from './dom-count';
import type { ConvertIssues } from './html-table';
import { htmlToMarkdown } from './markdown-convert';

export const EPUB_PARSER = { id: 'epub', version: '1.0.0' } as const;

/** EPUB 的一章；`url` 是书内绝对路径（如 `/OEBPS/ch1.xhtml`）。 */
export interface EpubChapter {
  href: string;
  url: string;
}

/**
 * 导入器只依赖这层最小接口，真实实现由 `@likecoin/epub-ts` 适配，
 * 测试可以注入假书，不必每次打一个 zip。
 */
export interface EpubBook {
  title: string;
  chapters: readonly EpubChapter[];
  load(url: string): Promise<Document>;
  readBinary(url: string): Promise<Uint8Array | null>;
}

export type OpenEpub = (bytes: Uint8Array) => Promise<EpubBook>;

const RESOLVE_BASE = 'https://epub.invalid';

async function openWithEpubTs(bytes: Uint8Array): Promise<EpubBook> {
  const { Book } = await import('@likecoin/epub-ts');
  const book = new Book(bytes);
  await book.opened;

  return {
    title: book.packaging.metadata.title ?? '',
    chapters: book.spine.spineItems.map((item) => ({
      href: item.href ?? '',
      url: item.url ?? '',
    })),
    async load(url) {
      return (await book.load(url)) as Document;
    },
    async readBinary(url) {
      const blob = (await book.archive?.request(url, 'blob')) as Blob | null | undefined;
      if (!blob) return null;
      return new Uint8Array(await blob.arrayBuffer());
    },
  };
}

/** 打开真实 EPUB（动态 import，不进入初始包），供导入器与测试共用。 */
export const openEpub: OpenEpub = openWithEpubTs;

function fallbackTitle(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

function chapterBody(document: Document): Element | null {
  return document.body ?? document.documentElement ?? null;
}

/** 书内相对资源解析为绝对路径：`../images/a.png` + `/OEBPS/text/ch1.xhtml`。 */
function resolveResource(chapterUrl: string, src: string): string {
  const resolved = new URL(src, `${RESOLVE_BASE}${chapterUrl}`);
  return decodeURIComponent(resolved.pathname);
}

/** 章节标题提升为二级标题；正文内部的其他标题保持原层级。 */
function promoteChapterHeading(body: Element, document: Document): void {
  const heading = body.querySelector('h1');
  if (!heading) return;
  const promoted = document.createElement('h2');
  promoted.innerHTML = heading.innerHTML;
  heading.replaceWith(promoted);
}

function headingText(body: Element): string {
  return body.querySelector('h1, h2')?.textContent?.trim() ?? '';
}

async function extractImages(input: {
  body: Element;
  chapterUrl: string;
  book: EpubBook;
  assets: ImportAsset[];
  warnings: string[];
}): Promise<void> {
  const { body, chapterUrl, book, assets, warnings } = input;
  for (const image of body.querySelectorAll('img')) {
    const resolvedSource = resolveImageSource(image);
    if (!resolvedSource) {
      warnings.push('图片缺少可用地址，已保留原引用');
      continue;
    }
    if (image.getAttribute('src')?.trim() !== resolvedSource) {
      image.setAttribute('src', resolvedSource);
    }

    if (resolvedSource.startsWith('data:')) {
      const decoded = decodeDataUri(resolvedSource);
      if (!decoded) {
        warnings.push('内联图片无法解码，已保留原引用');
        continue;
      }
      const name = assetName(assets.length + 1, '', decoded.mediaType);
      assets.push({ name, bytes: decoded.bytes, mediaType: decoded.mediaType });
      image.setAttribute('src', name);
      continue;
    }

    if (isAbsoluteUrl(resolvedSource)) continue;

    const resource = resolveResource(chapterUrl, resolvedSource);
    let bytes: Uint8Array | null;
    try {
      bytes = await book.readBinary(resource);
    } catch {
      bytes = null;
    }
    if (!bytes) {
      warnings.push(`图片无法读取，已保留引用：${resource}`);
      continue;
    }
    const mediaType = mediaTypeOfPath(resource);
    const name = assetName(assets.length + 1, resource, mediaType);
    assets.push({ name, bytes, mediaType });
    image.setAttribute('src', name);
  }
}

export function createEpubImporter(deps: {
  readBytes: (path: string) => Promise<Uint8Array>;
  openBook?: OpenEpub;
}): Importer {
  const openBook = deps.openBook ?? openEpub;

  return {
    kind: 'epub',

    supports(path) {
      return /\.epub$/i.test(path);
    },

    async import(input) {
      let book: EpubBook;
      try {
        book = await openBook(await deps.readBytes(input.path));
      } catch (error) {
        if (error instanceof TouchstoneError) throw error;
        throw new TouchstoneError('IMPORT_PARSE_FAILED', `Failed to parse EPUB: ${input.path}`, {
          cause: error,
        });
      }

      const blocks: string[] = [];
      const assets: ImportAsset[] = [];
      const warnings: string[] = [];
      const issues: ConvertIssues = { warnings, limitations: [] };
      let firstHeading = '';
      let source = zeroCounts();

      for (const chapter of book.chapters) {
        let document: Document;
        try {
          document = await book.load(chapter.url);
        } catch (error) {
          throw new TouchstoneError(
            'IMPORT_PARSE_FAILED',
            `Failed to read EPUB chapter: ${chapter.url}`,
            {
              cause: error,
            },
          );
        }
        const body = chapterBody(document);
        if (!body) continue;

        body.querySelectorAll('script, style, nav, footer').forEach((node) => node.remove());
        promoteChapterHeading(body, document);
        firstHeading ||= headingText(body);
        await extractImages({ body, chapterUrl: chapter.url, book, assets, warnings });

        const markdown = htmlToMarkdown(body.innerHTML, issues);
        if (markdown) blocks.push(markdown);
        source = addCounts(source, countDom(body));
      }

      if (blocks.length === 0) {
        throw new TouchstoneError(
          'IMPORT_NO_TEXT',
          `EPUB has no extractable content: ${input.path}`,
        );
      }

      return {
        title: book.title.trim() || firstHeading || fallbackTitle(input.originalPath || input.path),
        markdown: `${blocks.join('\n\n')}\n`,
        source,
        assets,
        warnings,
        unmeasured: [{ metric: 'footnotes', reason: 'absent' }],
        limitations: issues.limitations,
        parser: { ...EPUB_PARSER },
      };
    },
  };
}
