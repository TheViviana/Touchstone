import { TouchstoneError, countText, zeroCounts } from '@kernel';
import type { Importer } from '@ports';

export interface PdfTextItem {
  str: string;
  height: number;
  transform: number[];
}

export interface PdfPage {
  getTextContent(): Promise<{ items: readonly unknown[] }>;
}

export interface PdfDocument {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfPage>;
}

export type LoadPdfDocument = (data: Uint8Array) => Promise<PdfDocument>;

export const PDF_PARSER = { id: 'pdf', version: '1.0.0' } as const;

const MIN_PAGE_CHARS = 20;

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
  return pdfjs.getDocument({ data, useSystemFonts: true }).promise;
}

function textItem(value: unknown): PdfTextItem | null {
  if (typeof value !== 'object' || value === null) return null;
  const item = value as { str?: unknown; height?: unknown; transform?: unknown };
  if (typeof item.str !== 'string') return null;
  return {
    str: item.str,
    height: typeof item.height === 'number' ? item.height : 0,
    transform: Array.isArray(item.transform) ? item.transform.map(Number) : [],
  };
}

interface PositionedLine {
  text: string;
  height: number;
  y: number;
}

function groupLines(items: PdfTextItem[]): PositionedLine[] {
  const sorted = items
    .map((item) => ({
      text: item.str.trim(),
      height: item.height,
      x: item.transform[4] ?? 0,
      y: item.transform[5] ?? 0,
    }))
    .filter((item) => item.text !== '')
    .sort((left, right) => right.y - left.y || left.x - right.x);

  const lines: PositionedLine[] = [];
  for (const item of sorted) {
    const current = lines.at(-1);
    if (current && Math.abs(current.y - item.y) <= 1) {
      current.text = `${current.text} ${item.text}`;
      current.height = Math.max(current.height, item.height);
    } else {
      lines.push({ text: item.text, height: item.height, y: item.y });
    }
  }
  return lines;
}

function pageBlock(pageNumber: number, lines: PositionedLine[]): string {
  const title = lines.reduce((best, line) => (line.height > best.height ? line : best), lines[0]!);
  const body = lines.filter((line) => line !== title).map((line) => line.text);
  const head = `<!-- page: ${pageNumber} -->\n# ${title.text}`;
  return body.length === 0 ? head : `${head}\n\n${body.join('\n\n')}`;
}

function fallbackTitle(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export function createPdfImporter(deps: {
  readBytes: (path: string) => Promise<Uint8Array>;
  getDocument?: LoadPdfDocument;
}): Importer {
  const getDocument = deps.getDocument ?? loadWithPdfjs;

  return {
    kind: 'pdf',

    supports(path) {
      return /\.pdf$/i.test(path);
    },

    async import(input) {
      let pdf: PdfDocument;
      try {
        pdf = await getDocument(await deps.readBytes(input.path));
      } catch (error) {
        if (error instanceof TouchstoneError) throw error;
        throw new TouchstoneError('IMPORT_PARSE_FAILED', `无法解析 PDF：${input.path}`, {
          cause: error,
        });
      }

      const blocks: string[] = [];
      const source = zeroCounts();
      let title = '';
      let emptyPages = 0;

      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        const items = content.items
          .map(textItem)
          .filter((item): item is PdfTextItem => item !== null);
        const visibleChars = items.reduce((total, item) => total + item.str.trim().length, 0);
        const lines = groupLines(items);

        if (visibleChars < MIN_PAGE_CHARS || lines.length === 0) {
          emptyPages += 1;
          continue;
        }

        title ||= lines.reduce(
          (best, line) => (line.height > best.height ? line : best),
          lines[0]!,
        ).text;
        blocks.push(pageBlock(pageNumber, lines));
        // 每页字号最大的行就是输出里的页标题，源侧同样按"一页一标题"计数。
        source.headings += 1;
        source.chars += countText(lines.map((line) => line.text).join(' '));
      }

      if (emptyPages * 2 > pdf.numPages) {
        throw new TouchstoneError(
          'IMPORT_NO_TEXT',
          `疑似扫描件，v1 不做 OCR：${input.path}（${emptyPages}/${pdf.numPages} 页无文本层）`,
        );
      }
      if (blocks.length === 0) {
        throw new TouchstoneError('IMPORT_NO_TEXT', `PDF 没有可提取的文本：${input.path}`);
      }

      return {
        title: title || fallbackTitle(input.originalPath || input.path),
        markdown: `${blocks.join('\n\n')}\n`,
        source,
        assets: [],
        warnings: emptyPages > 0 ? [`${emptyPages} 页无文本层，已跳过`] : [],
        parser: { ...PDF_PARSER },
      };
    },
  };
}
