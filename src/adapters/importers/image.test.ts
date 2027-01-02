import { expect, test, vi } from 'vitest';
import type { ImportInput, OcrEngine, OcrPageResult } from '@ports';
import { createImageImporter, createVisionImageEngine } from './image';

function input(path: string, sha256: string, originalPath = path): ImportInput {
  return { path, sha256, originalPath };
}

function fakeOcr(pages: Record<string, OcrPageResult>): OcrEngine & { calls: string[] } {
  const calls: string[] = [];
  return {
    id: 'vision',
    calls,
    async recognize({ path }) {
      calls.push(path);
      const page = pages[path];
      if (!page) throw new Error(`missing page ${path}`);
      return page;
    },
  };
}

test('图片导入器支持全部图片扩展名，拒绝其他格式', () => {
  const importer = createImageImporter({
    readBytes: async () => new Uint8Array([1]),
    ocr: fakeOcr({}),
  });
  expect(importer.kind).toBe('image');
  for (const ext of ['png', 'jpg', 'JPEG', 'webp', 'heic', 'heif', 'tif', 'tiff', 'bmp', 'gif']) {
    expect(importer.supports(`/tmp/page.${ext}`)).toBe(true);
  }
  expect(importer.supports('/tmp/doc.pdf')).toBe(false);
});

test('单页：整页原图资产、OCR 摘要、limitations 与 parser', async () => {
  const ocr = fakeOcr({
    'inbox/originals/a.png': {
      width: 1200,
      height: 1600,
      lines: [
        { text: '备份策略', confidence: 0.99, bbox: [0.1, 0.05, 0.4, 0.1] },
        { text: '每周执行一次全量备份。', confidence: 0.5, bbox: [0.1, 0.2, 0.7, 0.23] },
      ],
    },
  });
  const importer = createImageImporter({
    readBytes: async () => new Uint8Array([1, 2, 3]),
    ocr,
  });

  const result = await importer.import(
    input('inbox/originals/a.png', 'sha-a', '/tmp/notes/clear.png'),
  );

  expect(result.title).toBe('备份策略');
  expect(result.markdown).toContain('<!-- page: 1 -->');
  expect(result.markdown).toContain('![第 1 页原图](page-1.png)');
  expect(result.markdown).toContain('# 备份策略');
  expect(result.assets).toEqual([
    { name: 'page-1.png', bytes: new Uint8Array([1, 2, 3]), mediaType: 'image/png' },
  ]);
  expect(result.ocr).toEqual({
    engine: 'vision',
    pages: 1,
    meanConfidence: 0.745,
    lowConfidenceCount: 1,
    lowConfidenceSamples: ['每周执行一次全量备份。'],
  });
  expect(result.parser).toEqual({ id: 'image', version: 'vision' });
  expect(result.unmeasured).toEqual([
    { metric: 'links', reason: 'unreachable' },
    { metric: 'footnotes', reason: 'unreachable' },
    { metric: 'tables', reason: 'unreachable' },
  ]);
  expect(result.limitations?.some((item) => item.metric === 'images')).toBe(true);
  expect(result.warnings).toEqual([]);
  expect(ocr.calls).toEqual(['inbox/originals/a.png']);
});

test('importMany：多页按顺序输出页锚点、原图资产与 JPEG 媒体类型', async () => {
  const ocr = fakeOcr({
    'inbox/originals/1.jpg': {
      width: 800,
      height: 1000,
      lines: [{ text: '第一页正文', confidence: 0.9, bbox: [0.1, 0.1, 0.8, 0.14] }],
    },
    'inbox/originals/2.jpg': {
      width: 800,
      height: 1000,
      lines: [{ text: '第二页正文', confidence: 0.9, bbox: [0.1, 0.1, 0.8, 0.14] }],
    },
  });
  const importer = createImageImporter({
    readBytes: async (path) => new Uint8Array(path.endsWith('.jpg') ? [9] : [0]),
    ocr,
  });

  const result = await importer.importMany!([
    input('inbox/originals/1.jpg', 'sha-1', '/tmp/1.jpg'),
    input('inbox/originals/2.jpg', 'sha-2', '/tmp/2.jpg'),
  ]);

  expect(result.title).toBe('1');
  expect(result.markdown).toContain('![第 1 页原图](page-1.jpg)');
  expect(result.markdown).toContain('![第 2 页原图](page-2.jpg)');
  expect(result.markdown.indexOf('第一页正文')).toBeLessThan(result.markdown.indexOf('第二页正文'));
  expect(result.assets.map((asset) => asset.name)).toEqual(['page-1.jpg', 'page-2.jpg']);
  expect(result.assets[0]?.mediaType).toBe('image/jpeg');
  expect(result.ocr?.pages).toBe(2);
});

test('无任何识别文字时抛出 IMPORT_NO_TEXT 并保留错误语义', async () => {
  const importer = createImageImporter({
    readBytes: async () => new Uint8Array([1]),
    ocr: fakeOcr({
      'inbox/originals/blank.png': { width: 800, height: 600, lines: [] },
    }),
  });
  await expect(
    importer.import(input('inbox/originals/blank.png', 'sha-blank', '/tmp/blank.png')),
  ).rejects.toMatchObject({ code: 'IMPORT_NO_TEXT' });
});

test('OCR 失败原样上抛，不伪造空结果', async () => {
  const importer = createImageImporter({
    readBytes: async () => new Uint8Array([1]),
    ocr: fakeOcr({}),
  });
  await expect(
    importer.import(input('inbox/originals/missing.png', 'sha', '/tmp/missing.png')),
  ).rejects.toThrow(/missing page/);
});

test('原生图片引擎探测与空输入校验', async () => {
  const engine = createVisionImageEngine({
    readBytes: async () => new Uint8Array([1]),
    ocr: fakeOcr({}),
  });
  expect(engine.id).toBe('vision');
  expect(await engine.isAvailable()).toEqual({ available: true, version: 'vision' });
  await expect(engine.parse({ pages: [] })).rejects.toMatchObject({ code: 'IMPORT_NO_TEXT' });
});

test('未知扩展名回落到 png 媒体类型，标题回落到文件名', async () => {
  const ocr = fakeOcr({
    'inbox/originals/a.avif': {
      width: 600,
      height: 800,
      lines: [{ text: '正文内容', confidence: 0.95, bbox: [0.1, 0.1, 0.8, 0.15] }],
    },
  });
  const engine = createVisionImageEngine({ readBytes: async () => new Uint8Array([7]), ocr });
  const result = await engine.parse({
    pages: [input('inbox/originals/a.avif', 'sha', '/tmp/photo.heic')],
    timeoutMs: 1234,
  });
  expect(result.assets[0]).toEqual({
    name: 'page-1.heic',
    bytes: new Uint8Array([7]),
    mediaType: 'image/heic',
  });
  expect(result.title).toBe('photo');
});

test('低置信度样本为空时不写入 lowConfidenceSamples', async () => {
  const engine = createVisionImageEngine({
    readBytes: async () => new Uint8Array([1]),
    ocr: fakeOcr({
      'inbox/originals/a.png': {
        width: 600,
        height: 800,
        lines: [{ text: '清晰正文', confidence: 0.95, bbox: [0.1, 0.1, 0.8, 0.15] }],
      },
    }),
  });
  const result = await engine.parse({
    pages: [input('inbox/originals/a.png', 'sha', '/tmp/a.png')],
  });
  expect(result.ocr?.lowConfidenceSamples).toBeUndefined();
  expect(result.ocr?.lowConfidenceCount).toBe(0);
});

test('多页时标题取首个标题，缺失标题回落到首张文件名', async () => {
  const ocr = fakeOcr({
    'inbox/originals/1.png': {
      width: 600,
      height: 800,
      lines: [{ text: '第一页正文', confidence: 0.9, bbox: [0.1, 0.1, 0.8, 0.15] }],
    },
    'inbox/originals/2.png': {
      width: 600,
      height: 800,
      lines: [{ text: '第二页正文', confidence: 0.9, bbox: [0.1, 0.1, 0.8, 0.15] }],
    },
  });
  const engine = createVisionImageEngine({ readBytes: async () => new Uint8Array([1]), ocr });
  const result = await engine.parse({
    pages: [
      input('inbox/originals/1.png', 'sha-1', '/tmp/notes/alpha.png'),
      input('inbox/originals/2.png', 'sha-2', '/tmp/notes/beta.png'),
    ],
  });
  expect(result.title).toBe('alpha');
  expect(result.ocr?.pages).toBe(2);
  expect(result.markdown).toContain('<!-- page: 2 -->');
});

test('未知扩展名不带 mediaType，空 originalPath 回落到工作区路径', async () => {
  const ocr = fakeOcr({
    'inbox/originals/scan.avif': {
      width: 600,
      height: 800,
      lines: [{ text: '正文内容', confidence: 0.95, bbox: [0.1, 0.1, 0.8, 0.15] }],
    },
  });
  const engine = createVisionImageEngine({ readBytes: async () => new Uint8Array([7]), ocr });
  const result = await engine.parse({
    pages: [{ path: 'inbox/originals/scan.avif', sha256: 'sha', originalPath: '' }],
  });
  expect(result.assets[0]).toEqual({ name: 'page-1.avif', bytes: new Uint8Array([7]) });
  expect(result.title).toBe('scan');
});

test('OCR 引擎注入点可记录超时参数', async () => {
  const recognize = vi.fn(async (): Promise<OcrPageResult> => ({
    width: 600,
    height: 800,
    lines: [{ text: '正文', confidence: 0.9, bbox: [0.1, 0.1, 0.8, 0.15] }],
  }));
  const engine = createVisionImageEngine({
    readBytes: async () => new Uint8Array([1]),
    ocr: { id: 'fake', recognize },
  });
  await engine.parse({
    pages: [input('inbox/originals/a.png', 'sha', '/tmp/a.png')],
    timeoutMs: 4321,
  });
  expect(recognize).toHaveBeenCalledWith({ path: 'inbox/originals/a.png', timeoutMs: 4321 });
});
