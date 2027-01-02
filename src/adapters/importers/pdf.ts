import type { PdfPageSignal, PdfPreflightResult } from '@kernel';
import { PDF_TEXT_PAGE_MIN_CHARS, TouchstoneError, analyzePdfPreflight } from '@kernel';
import type { ImportInput, Importer } from '@ports';
import type { PdfLinkAnnotation, PdfPageInput, PdfRule, PdfTextItem } from './pdf-layout';
import { buildPdfMarkdown } from './pdf-layout';
import { multiColumnLayout, rulesTable } from './pdf-layout-grid';

interface PdfRawPage {
  getTextContent(): Promise<{
    items: readonly unknown[];
    styles?: Record<string, { fontFamily?: unknown }>;
  }>;
  getOperatorList?(): Promise<{ fnArray: readonly number[]; argsArray: readonly unknown[][] }>;
  getAnnotations?(): Promise<readonly unknown[]>;
}

/** pdfjs 的算子编号随版本变化，由加载器把真实编号注入，布局层只认这几个名字。 */
interface PdfOpCodes {
  constructPath: number;
  rectangle: number;
  image: number;
  jpeg: number;
  /** 其余图片绘制算子：图片组/重复/蒙版，预检与布局都按图片计数。 */
  extraImages?: readonly number[];
}

export interface PdfDocument {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfRawPage>;
  ops?: PdfOpCodes;
}

export type LoadPdfDocument = (data: Uint8Array) => Promise<PdfDocument>;

export const PDF_PARSER = { id: 'pdf', version: '2.0.0' } as const;

export interface WorkerHost<T> {
  workerPort: T | null;
}

type CreateWorker<T> = () => Promise<T>;

/** 由 Vite 打包成独立 worker 文件；WebView 里 pdfjs 必须要有 worker 才能解析。 */
async function createPdfWorker(): Promise<Worker> {
  const { default: PdfWorker } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker');
  return new PdfWorker();
}

export async function ensurePdfWorker<T = Worker>(
  host: WorkerHost<T>,
  options: { createWorker?: CreateWorker<T>; canUseWorker?: () => boolean } = {},
): Promise<void> {
  if (host.workerPort) return;
  const canUseWorker = options.canUseWorker ?? (() => typeof Worker !== 'undefined');
  if (!canUseWorker()) return;
  host.workerPort = options.createWorker
    ? await options.createWorker()
    : ((await createPdfWorker()) as T);
}

async function loadWithPdfjs(data: Uint8Array): Promise<PdfDocument> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  await ensurePdfWorker(pdfjs.GlobalWorkerOptions);
  const document = await pdfjs.getDocument({ data, useSystemFonts: true }).promise;
  return {
    numPages: document.numPages,
    ops: {
      constructPath: pdfjs.OPS.constructPath,
      rectangle: pdfjs.OPS.rectangle,
      image: pdfjs.OPS.paintImageXObject,
      jpeg: pdfjs.OPS.paintInlineImageXObject,
      extraImages: [
        pdfjs.OPS.paintInlineImageXObjectGroup,
        pdfjs.OPS.paintImageXObjectRepeat,
        pdfjs.OPS.paintImageMaskXObject,
        pdfjs.OPS.paintImageMaskXObjectGroup,
        pdfjs.OPS.paintImageMaskXObjectRepeat,
      ],
    },
    getPage(pageNumber) {
      return document.getPage(pageNumber) as unknown as Promise<PdfRawPage>;
    },
  };
}

function textItem(
  value: unknown,
  styles?: Record<string, { fontFamily?: unknown }>,
): PdfTextItem | null {
  if (typeof value !== 'object' || value === null) return null;
  const item = value as {
    str?: unknown;
    height?: unknown;
    width?: unknown;
    transform?: unknown;
    fontName?: unknown;
  };
  if (typeof item.str !== 'string') return null;
  const transform = Array.isArray(item.transform) ? item.transform.map(Number) : [];
  const fontName = typeof item.fontName === 'string' ? item.fontName : undefined;
  const family = fontName === undefined ? undefined : styles?.[fontName]?.fontFamily;
  return {
    text: item.str,
    x: transform[4] ?? 0,
    y: transform[5] ?? 0,
    width: typeof item.width === 'number' ? item.width : 0,
    height: typeof item.height === 'number' ? item.height : 0,
    ...(fontName === undefined ? {} : { fontName }),
    ...(typeof family === 'string' ? { fontFamily: family } : {}),
    link: null,
  };
}

interface RawAnnotation {
  subtype?: unknown;
  url?: unknown;
  rect?: unknown;
}

function linkAnnotations(annotations: readonly unknown[]): PdfLinkAnnotation[] {
  const links: PdfLinkAnnotation[] = [];
  for (const value of annotations) {
    if (typeof value !== 'object' || value === null) continue;
    const annotation = value as RawAnnotation;
    if (typeof annotation.subtype !== 'string' || annotation.subtype !== 'Link') continue;
    if (typeof annotation.url !== 'string' || annotation.url.trim() === '') continue;
    const rect = Array.isArray(annotation.rect) ? annotation.rect.map(Number) : [];
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = rect;
    links.push({
      url: annotation.url,
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      width: Math.abs(x2 - x1),
      height: Math.abs(y2 - y1),
    });
  }
  return links;
}

function rectangleRules(x: number, y: number, width: number, height: number): PdfRule[] {
  return [
    { x1: x, y1: y, x2: x + width, y2: y },
    { x1: x, y1: y + height, x2: x + width, y2: y + height },
    { x1: x, y1: y, x2: x, y2: y + height },
    { x1: x + width, y1: y, x2: x + width, y2: y + height },
  ];
}

function pathRules(args: readonly unknown[], codes: PdfOpCodes): PdfRule[] {
  const [first, second] = args;
  const ops =
    Array.isArray(first) && first.every((value) => typeof value === 'number')
      ? (first as number[])
      : typeof first === 'number'
        ? [first]
        : [];
  const coords = Array.isArray(second)
    ? (second as unknown[]).filter((value): value is number => typeof value === 'number')
    : args.slice(1).filter((value): value is number => typeof value === 'number');
  if (ops.length === 0 || coords.length === 0) return [];

  const rules: PdfRule[] = [];
  let cursor = 0;
  let previous: { x: number; y: number } | null = null;
  for (const op of ops) {
    if (op === codes.rectangle) {
      const [x = 0, y = 0, width = 0, height = 0] = coords.slice(cursor, cursor + 4);
      cursor += 4;
      if (
        [x, y, width, height].every((value) => Number.isFinite(value)) &&
        width !== 0 &&
        height !== 0
      ) {
        rules.push(...rectangleRules(x, y, width, height));
      }
      previous = null;
      continue;
    }
    if (cursor + 2 > coords.length) break;
    const x = coords[cursor] ?? 0;
    const y = coords[cursor + 1] ?? 0;
    cursor += 2;
    if (previous) rules.push({ x1: previous.x, y1: previous.y, x2: x, y2: y });
    previous = { x, y };
  }
  return rules;
}

interface OpSummary {
  rules: PdfRule[];
  images: number;
}

/** 读算子列表：规则线取 `constructPath`，图片按 `paintImageXObject`/`paintJpegXObject` 计数。 */
function summarizeOps(
  list: { fnArray: readonly number[]; argsArray: readonly unknown[][] },
  codes: PdfOpCodes | undefined,
): OpSummary {
  const summary: OpSummary = { rules: [], images: 0 };
  if (!codes) return summary;
  const imageOps = new Set<number>([codes.image, codes.jpeg, ...(codes.extraImages ?? [])]);
  list.fnArray.forEach((fn, index) => {
    if (imageOps.has(fn)) {
      summary.images += 1;
      return;
    }
    if (fn !== codes.constructPath) return;
    summary.rules.push(...pathRules(list.argsArray[index] ?? [], codes));
  });
  return summary;
}

function attachLinks(items: PdfTextItem[], links: readonly PdfLinkAnnotation[]): void {
  if (links.length === 0) return;
  for (const item of items) {
    const link = links.find(
      (candidate) =>
        item.x >= candidate.x - 2 &&
        item.x <= candidate.x + candidate.width + 2 &&
        item.y >= candidate.y - 2 &&
        item.y <= candidate.y + candidate.height + 2,
    );
    if (link) item.link = link.url;
  }
}

async function pageLayout(
  page: PdfRawPage,
  codes: PdfOpCodes | undefined,
): Promise<PdfPageInput['layout']> {
  const content = await page.getTextContent();
  const items = content.items
    .map((value) => textItem(value, content.styles))
    .filter((item): item is PdfTextItem => item !== null);
  const annotations = page.getAnnotations ? await page.getAnnotations() : [];
  const links = linkAnnotations(annotations);
  attachLinks(items, links);
  const ops = page.getOperatorList
    ? summarizeOps(await page.getOperatorList(), codes)
    : { rules: [], images: 0 };
  return { items, rules: ops.rules, links, images: ops.images };
}

function fallbackTitle(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

function visibleChars(items: readonly PdfTextItem[]): number {
  return items.reduce((total, item) => total + item.text.replace(/\s/g, '').length, 0);
}

function isPasswordError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'PasswordException'
  );
}

function parseFailure(path: string, error: unknown): TouchstoneError {
  if (error instanceof TouchstoneError) return error;
  const message = isPasswordError(error)
    ? `PDF is password-protected; remove the password before importing: ${path}`
    : `Failed to parse PDF: ${path}`;
  return new TouchstoneError('IMPORT_PARSE_FAILED', message, { cause: error });
}

async function pageSignal(
  page: PdfRawPage,
  codes: PdfOpCodes | undefined,
  pageNumber: number,
): Promise<PdfPageSignal> {
  const content = await page.getTextContent();
  const items = content.items
    .map((value) => textItem(value, content.styles))
    .filter((item): item is PdfTextItem => item !== null);
  const ops = page.getOperatorList
    ? summarizeOps(await page.getOperatorList(), codes)
    : { rules: [], images: 0 };
  const layout = { items, rules: ops.rules, links: [], images: ops.images };
  return {
    page: pageNumber,
    chars: visibleChars(items),
    images: ops.images,
    rules: ops.rules.length,
    multiColumn: multiColumnLayout(layout),
    table: rulesTable(layout) !== null,
  };
}

export interface PdfImporter extends Importer {
  /** 只读预检：逐页文本层/图片/版面信号 → 整书路由建议（ADR 0104）。 */
  preflight(input: ImportInput): Promise<PdfPreflightResult>;
}

export function createPdfImporter(deps: {
  readBytes: (path: string) => Promise<Uint8Array>;
  getDocument?: LoadPdfDocument;
}): PdfImporter {
  const getDocument = deps.getDocument ?? loadWithPdfjs;

  return {
    kind: 'pdf',

    supports(path) {
      return /\.pdf$/i.test(path);
    },

    async preflight(input) {
      let pdf: PdfDocument;
      try {
        pdf = await getDocument(await deps.readBytes(input.path));
      } catch (error) {
        if (isPasswordError(error)) return analyzePdfPreflight({ pages: [], encrypted: true });
        throw parseFailure(input.path, error);
      }

      const signals: PdfPageSignal[] = [];
      const unreadablePages: number[] = [];
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        try {
          signals.push(await pageSignal(await pdf.getPage(pageNumber), pdf.ops, pageNumber));
        } catch {
          unreadablePages.push(pageNumber);
          signals.push({ page: pageNumber, chars: 0, images: 0 });
        }
      }
      return analyzePdfPreflight({ pages: signals, unreadablePages });
    },

    async import(input) {
      let pdf: PdfDocument;
      try {
        pdf = await getDocument(await deps.readBytes(input.path));
      } catch (error) {
        throw parseFailure(input.path, error);
      }

      const pages: PdfPageInput[] = [];
      const emptyPages: number[] = [];

      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const layout = await pageLayout(page, pdf.ops);
        if (visibleChars(layout.items) < PDF_TEXT_PAGE_MIN_CHARS || layout.items.length === 0) {
          emptyPages.push(pageNumber);
          continue;
        }
        pages.push({ pageNumber, layout });
      }

      if (emptyPages.length * 2 > pdf.numPages) {
        throw new TouchstoneError(
          'IMPORT_NO_TEXT',
          `Likely scanned document; OCR is not supported in v1: ${input.path} (${emptyPages.length}/${pdf.numPages} pages have no text layer)`,
        );
      }
      if (pages.length === 0) {
        throw new TouchstoneError('IMPORT_NO_TEXT', `PDF has no extractable text: ${input.path}`);
      }

      const result = buildPdfMarkdown(pages, { emptyPages });
      return {
        title: result.title || fallbackTitle(input.originalPath || input.path),
        markdown: result.markdown,
        source: result.source,
        assets: [],
        warnings: result.warnings,
        unmeasured: result.unmeasured,
        limitations: result.limitations,
        parser: { ...PDF_PARSER },
      };
    },
  };
}
