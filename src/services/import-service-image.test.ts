import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createImageImporter,
  createImporterRegistry,
  createMemoryImportStore,
  createMemoryJobQueue,
  createVisionImageEngine,
} from '@adapters';
import type { ImageEngineSelection, ImageParseEngine, Importer, OcrEngine } from '@ports';
import { expect, test } from 'vitest';
import { createImportService } from './import-service';

const clock = { now: () => '2026-12-20T10:00:00+08:00' };
const IMAGE_SOURCE = resolve(process.cwd(), 'fixtures/import/image/clear-zh-page.png');

function imageOcr(): OcrEngine {
  return {
    id: 'vision',
    recognize: async () => ({
      width: 1200,
      height: 1600,
      lines: [
        { text: '备份策略', confidence: 0.99, bbox: [0.1, 0.05, 0.4, 0.1] },
        { text: '每周执行一次全量备份。', confidence: 0.55, bbox: [0.1, 0.2, 0.7, 0.23] },
      ],
    }),
  };
}

function imageSetup(imageEngines?: (builtin: ImageParseEngine) => ImageEngineSelection) {
  const store = createMemoryImportStore({
    sources: { [IMAGE_SOURCE]: new Uint8Array(readFileSync(IMAGE_SOURCE)) },
  });
  const readBytes = (path: string) => store.readBytes(path);
  const ocr = imageOcr();
  const imageImporter = createImageImporter({ readBytes, ocr });
  const builtin = createVisionImageEngine({ readBytes, ocr });
  const service = createImportService({
    store,
    registry: createImporterRegistry([imageImporter]),
    clock,
    ids: { next: (prefix) => `${prefix}-1` },
    jobs: createMemoryJobQueue({ clock }),
    ...(imageEngines ? { imageEngines: imageEngines(builtin) } : {}),
  });
  return { store, service };
}

test('图片导入透传 OCR 摘要到覆盖报告，未确认前停在 needs-confirmation', async () => {
  const { store, service } = imageSetup((builtin) => ({ mode: 'builtin', builtin }));

  const outcome = (await service.start([IMAGE_SOURCE]))[0]!;
  const report = store.coverage(outcome.noteId)!;
  const staged = store.staging(outcome.noteId)!;

  expect(staged.source.kind).toBe('image');
  expect(report.ocr).toMatchObject({
    engine: 'vision',
    pages: 1,
    lowConfidenceCount: 1,
    lowConfidenceSamples: ['每周执行一次全量备份。'],
  });
  expect(report.verdict).toBe('needs-confirmation');
  expect(report.engine).toEqual({ id: 'builtin', version: 'vision' });
  expect(report.ratios.images).toBe(1);
  expect(staged.body).toContain('<!-- page: 1 -->');
  expect(staged.body).toContain('![第 1 页原图](attachments/');
});

test('未提供 imageEngines 时图片导入走导入器 importMany 且仍记录内置引擎', async () => {
  const { store, service } = imageSetup();

  const outcome = (await service.start([IMAGE_SOURCE]))[0]!;
  const report = store.coverage(outcome.noteId)!;

  expect(report.ocr?.engine).toBe('vision');
  expect(report.engine).toEqual({ id: 'builtin', version: 'vision' });
  expect(report.verdict).toBe('needs-confirmation');
});

test('图片导入 mineru 引擎成功时记录 mineru 引擎标识与版本', async () => {
  const mineru: ImageParseEngine = {
    id: 'mineru',
    isAvailable: async () => ({ available: true, version: '2.1.0' }),
    parse: async () => ({
      title: '外部标题',
      markdown: '<!-- page: 1 -->\n\n# 外部标题\n\n正文内容\n',
      source: {
        chars: 8,
        headings: 1,
        links: 0,
        images: 1,
        tables: 0,
        tableRows: 0,
        tableCells: 0,
        footnotes: 0,
      },
      assets: [],
      warnings: [],
      ocr: {
        engine: 'mineru',
        pages: 1,
        meanConfidence: 0.95,
        lowConfidenceCount: 0,
      },
      parser: { id: 'mineru', version: '2.1.0', mode: 'pipeline' },
    }),
  };
  const { store, service } = imageSetup((builtin) => ({
    mode: 'mineru',
    builtin,
    mineru,
  }));

  const outcome = (await service.start([IMAGE_SOURCE]))[0]!;
  const report = store.coverage(outcome.noteId)!;

  expect(report.engine).toEqual({ id: 'mineru', version: '2.1.0', mode: 'pipeline' });
  expect(report.ocr?.engine).toBe('mineru');
  expect(store.records()[0]?.parser).toEqual({
    id: 'mineru',
    version: '2.1.0',
    mode: 'pipeline',
  });
});

test('图片导入器未实现 importMany 且无 imageEngines 时回退单页 import', async () => {
  const store = createMemoryImportStore({
    sources: { [IMAGE_SOURCE]: new Uint8Array(readFileSync(IMAGE_SOURCE)) },
  });
  const importer: Importer = {
    kind: 'image',
    supports: (path) => path.endsWith('.png'),
    import: async () => ({
      title: '单页图片',
      markdown: '<!-- page: 1 -->\n\n正文\n',
      source: {
        chars: 2,
        headings: 0,
        links: 0,
        images: 0,
        tables: 0,
        tableRows: 0,
        tableCells: 0,
        footnotes: 0,
      },
      assets: [],
      warnings: [],
      parser: { id: 'image', version: 'vision' },
    }),
  };
  const service = createImportService({
    store,
    registry: createImporterRegistry([importer]),
    clock,
    ids: { next: (prefix) => `${prefix}-1` },
    jobs: createMemoryJobQueue({ clock }),
  });

  const outcome = (await service.start([IMAGE_SOURCE]))[0]!;

  expect(store.staging(outcome.noteId)?.title).toBe('单页图片');
  expect(store.coverage(outcome.noteId)?.engine).toEqual({ id: 'builtin', version: 'vision' });
});
