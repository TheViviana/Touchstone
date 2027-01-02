import type { CoverageLimitation, UnmeasuredMetric } from '@kernel';
import { TouchstoneError } from '@kernel';
import type { ImageParseEngine, ImportInput, ImportResult, Importer, OcrEngine } from '@ports';
import { embedPageImages, layoutImagePages } from './image-layout';
import type { ImageLayoutPage } from './image-layout';

export const IMAGE_PARSER = { id: 'image', version: 'vision' } as const;
export const VISION_ENGINE_VERSION = 'vision';

const IMAGE_EXTENSION = /\.(png|jpe?g|webp|heic|heif|tiff?|bmp|gif)$/i;

const MEDIA_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  bmp: 'image/bmp',
  gif: 'image/gif',
};

const IMAGE_LIMITATIONS: readonly CoverageLimitation[] = [
  { metric: 'headings', detail: '标题按行高启发式判定，误判可在正文中手动调整' },
  { metric: 'links', detail: '原生 OCR 不识别链接目标' },
  { metric: 'images', detail: '原生 OCR 不拆分页内插图，整页原图按 1 页 1 张计入' },
  { metric: 'tables', detail: '原生 OCR 不保留表格结构，表格文字按普通文本输出' },
  { metric: 'footnotes', detail: '原生 OCR 不识别脚注结构' },
];

const IMAGE_UNMEASURED: readonly UnmeasuredMetric[] = [
  { metric: 'links', reason: 'unreachable' },
  { metric: 'footnotes', reason: 'unreachable' },
  { metric: 'tables', reason: 'unreachable' },
];

function basename(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

function extensionOf(path: string): string {
  const name = basename(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function fallbackTitle(path: string): string {
  const name = basename(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export interface ImageEngineDeps {
  readBytes: (path: string) => Promise<Uint8Array>;
  ocr: OcrEngine;
}

/** 原生图片引擎（builtin）：逐页 OCR → 版面重排 → 整页原图资产 → 覆盖计数与 OCR 摘要。 */
export function createVisionImageEngine(deps: ImageEngineDeps): ImageParseEngine {
  return {
    id: 'vision',
    async isAvailable() {
      return { available: true, version: VISION_ENGINE_VERSION };
    },
    async parse(input) {
      if (input.pages.length === 0) {
        throw new TouchstoneError('IMPORT_NO_TEXT', 'No image pages to recognize');
      }
      const first = input.pages[0]!;
      const layoutPages: ImageLayoutPage[] = [];
      const assets: ImportResult['assets'] = [];
      for (const [index, page] of input.pages.entries()) {
        const pageNumber = index + 1;
        const sourcePath = page.originalPath || page.path;
        const extension = extensionOf(sourcePath) || 'png';
        const bytes = await deps.readBytes(page.path);
        const name = `page-${pageNumber}.${extension}`;
        const mediaType = MEDIA_TYPES[extension];
        assets.push({
          name,
          bytes,
          ...(mediaType ? { mediaType } : {}),
        });
        const recognized = await deps.ocr.recognize({
          path: page.path,
          ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
        });
        layoutPages.push({
          pageNumber,
          width: recognized.width,
          height: recognized.height,
          lines: recognized.lines,
        });
      }

      const layout = layoutImagePages(layoutPages);
      const fallbackPath = first.originalPath || first.path;
      if (layout.lineCount === 0) {
        throw new TouchstoneError(
          'IMPORT_NO_TEXT',
          `No recognizable text in image: ${fallbackPath}`,
        );
      }
      const markdown = embedPageImages(layout.markdown, assets);
      return {
        title: layout.title ?? fallbackTitle(fallbackPath),
        markdown,
        source: layout.source,
        assets,
        warnings: [],
        unmeasured: [...IMAGE_UNMEASURED],
        limitations: [...IMAGE_LIMITATIONS],
        ocr: {
          engine: 'vision',
          pages: input.pages.length,
          meanConfidence: layout.meanConfidence,
          lowConfidenceCount: layout.lowConfidenceCount,
          ...(layout.lowConfidenceSamples.length > 0
            ? { lowConfidenceSamples: layout.lowConfidenceSamples }
            : {}),
        },
        parser: { ...IMAGE_PARSER },
      };
    },
  };
}

export function createImageImporter(deps: ImageEngineDeps): Importer {
  const engine = createVisionImageEngine(deps);
  return {
    kind: 'image',
    supports(path) {
      return IMAGE_EXTENSION.test(path);
    },
    import(input: ImportInput) {
      return engine.parse({ pages: [input] });
    },
    importMany(inputs: readonly ImportInput[]) {
      return engine.parse({ pages: inputs });
    },
  };
}
