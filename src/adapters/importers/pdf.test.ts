import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TouchstoneError, buildRatios, countMarkdown } from '@kernel';
import { expect, test, vi } from 'vitest';
import { compareGolden, formatGoldenFailure } from '../../../tests/import/golden.mjs';
import type { PdfDocument } from './pdf';
import { createPdfImporter, ensurePdfWorker } from './pdf';

const fixtures = resolve(process.cwd(), 'fixtures/import');
const importer = createPdfImporter({
  readBytes: async (path) => new Uint8Array(readFileSync(path)),
});

function item(str: string, height: number, x: number, y: number) {
  return { str, height, transform: [1, 0, 0, 1, x, y] };
}

function fakeDocument(pages: unknown[][]): PdfDocument {
  return {
    numPages: pages.length,
    async getPage(pageNumber) {
      return { getTextContent: async () => ({ items: pages[pageNumber - 1] ?? [] }) };
    },
  };
}

function fakeImporter(pages: unknown[][]) {
  return createPdfImporter({
    readBytes: async () => new Uint8Array(),
    getDocument: async () => fakeDocument(pages),
  });
}

test('文本层 PDF 与 expected/pdf.md 逐字一致', async () => {
  const source = `${fixtures}/pdf/text-layer.pdf`;
  const expected = readFileSync(`${fixtures}/expected/pdf.md`, 'utf8');
  const result = await importer.import({ path: source, sha256: 'sha', originalPath: source });
  const comparison = compareGolden({ name: 'pdf', actual: result.markdown, expected });

  expect(comparison.ok, formatGoldenFailure(comparison)).toBe(true);
  expect(result.markdown).toContain('<!-- page: 1 -->');
  expect(result.markdown).toContain('# Backup Strategy: Full and Incremental');
  expect(result.title).toBe('Backup Strategy: Full and Incremental');
  expect(result.parser.id).toBe('pdf');
  expect(result.source).toMatchObject({ headings: 2, links: 0, images: 0, tables: 0 });
  expect(result.source.chars).toBeGreaterThan(0);
  expect(buildRatios(result.source, countMarkdown(result.markdown)).chars).toBe(1);
});

test('扫描件返回 IMPORT_NO_TEXT，不产出正文', async () => {
  const source = `${fixtures}/pdf/scanned.pdf`;
  await expect(
    importer.import({ path: source, sha256: 'sha', originalPath: source }),
  ).rejects.toMatchObject({ code: 'IMPORT_NO_TEXT', message: expect.stringContaining('OCR') });
});

test('两栏 PDF：无法判定表格结构时登记 unreachable，链接按 Link 注释计数', async () => {
  const source = `${fixtures}/pdf/two-column.pdf`;
  const result = await importer.import({ path: source, sha256: 'sha', originalPath: source });

  expect(result.source.links).toBe(1);
  expect(result.source.tables).toBe(0);
  expect(result.unmeasured).toContainEqual({ metric: 'tables', reason: 'unreachable' });
  expect(result.warnings.join('\n')).toContain('多列文本');
  expect(result.markdown).toContain('[Left column first line about backup planning.]');
});

test('只认 PDF 扩展名', () => {
  expect(importer.supports('a.pdf')).toBe(true);
  expect(importer.supports('A.PDF')).toBe(true);
  expect(importer.supports('a.md')).toBe(false);
  expect(importer.supports('a.docx')).toBe(false);
});

test('无文本层页被跳过并给出警告，不阻断其余页面', async () => {
  const result = await fakeImporter([
    [item('Title', 18, 10, 700), item('Body text long enough for a page.', 12, 10, 680)],
    [],
  ]).import({ path: 'inbox/originals/a.pdf', sha256: 'sha', originalPath: '/tmp/a.pdf' });

  expect(result.markdown).toBe('<!-- page: 1 -->\n# Title\n\nBody text long enough for a page.\n');
  expect(result.warnings).toEqual(['1 页无文本层，已跳过']);
  expect(result.source).toMatchObject({ headings: 1, links: 0, images: 0, tables: 0 });
});

test('解析失败映射为 IMPORT_PARSE_FAILED，不吞掉原有错误码', async () => {
  await expect(
    createPdfImporter({
      readBytes: async () => new Uint8Array(),
      getDocument: async () => {
        throw new Error('bad pdf');
      },
    }).import({ path: 'inbox/originals/a.pdf', sha256: 'sha', originalPath: '/tmp/a.pdf' }),
  ).rejects.toMatchObject({ code: 'IMPORT_PARSE_FAILED' });

  await expect(
    createPdfImporter({
      readBytes: async () => {
        throw new TouchstoneError('FILE_ESCAPE', '越界');
      },
    }).import({ path: 'inbox/originals/a.pdf', sha256: 'sha', originalPath: '/tmp/a.pdf' }),
  ).rejects.toMatchObject({ code: 'FILE_ESCAPE' });
});

test('浏览器环境缺少 worker 时注入打包好的 pdf worker', async () => {
  const host: { workerPort: { id: number } | null } = { workerPort: null };
  const worker = { id: 1 };

  await ensurePdfWorker(host, { createWorker: async () => worker, canUseWorker: () => true });

  expect(host.workerPort).toBe(worker);
});

test('已有 worker 端口时不重复创建', async () => {
  const existing = { id: 7 };
  const host = { workerPort: existing };
  const createWorker = vi.fn(async () => ({ id: 8 }));

  await ensurePdfWorker(host, { createWorker, canUseWorker: () => true });

  expect(createWorker).not.toHaveBeenCalled();
  expect(host.workerPort).toBe(existing);
});

test('没有 Worker 全局（Node 测试环境）时不设置端口', async () => {
  const host: { workerPort: { id: number } | null } = { workerPort: null };
  const createWorker = vi.fn(async () => ({ id: 9 }));

  await ensurePdfWorker(host, { createWorker, canUseWorker: () => false });

  expect(createWorker).not.toHaveBeenCalled();
  expect(host.workerPort).toBeNull();
});

test('算子列表：矩形与折线规则线、图片计数、链接注释挂到所在文本项', async () => {
  const codes = { constructPath: 1, rectangle: 2, image: 3, jpeg: 4 };
  const doc: PdfDocument = {
    numPages: 1,
    ops: codes,
    async getPage() {
      return {
        async getTextContent() {
          return {
            items: [
              item('Title', 18, 10, 700),
              item('Body text long enough for a page of layout.', 12, 10, 660),
              null,
              { str: 5 },
              { str: 'no transform' },
            ],
          };
        },
        async getAnnotations() {
          return [
            null,
            { subtype: 'Widget' },
            { subtype: 'Link', url: '   ', rect: [0, 0, 10, 10] },
            { subtype: 'Link', url: 'https://example.com/a b(c)', rect: [12, 698, 6, 706] },
          ];
        },
        async getOperatorList() {
          return {
            fnArray: [codes.constructPath, codes.constructPath, codes.image, codes.jpeg, 99],
            argsArray: [
              [[codes.rectangle], [10, 20, 100, 30]],
              [
                [codes.constructPath, codes.constructPath],
                [0, 0, 50, 50, 100, 0],
              ],
              [],
              [],
              [],
            ],
          };
        },
      };
    },
  };
  const result = await createPdfImporter({
    readBytes: async () => new Uint8Array(),
    getDocument: async () => doc,
  }).import({ path: 'inbox/a.pdf', sha256: 's', originalPath: '/dir/doc' });

  expect(result.markdown).toContain('[Title](https://example.com/a%20b%28c%29)');
  expect(result.source.links).toBe(1);
  expect(result.source.images).toBe(2);
  expect(result.warnings.join('\n')).toContain('内嵌图片 2 张');
  expect(result.limitations?.some((item) => item.metric === 'images')).toBe(true);
  expect(result.title).toBe('Title');
});

test('无算子编码或算子参数残缺时不抛错', async () => {
  const noOps: PdfDocument = {
    numPages: 1,
    async getPage() {
      return {
        async getTextContent() {
          return { items: [item('Only text, no ops list, still long enough.', 12, 0, 700)] };
        },
      };
    },
  };
  const plain = await createPdfImporter({
    readBytes: async () => new Uint8Array(),
    getDocument: async () => noOps,
  }).import({ path: 'a.pdf', sha256: 's', originalPath: 'a' });
  expect(plain.markdown).toContain('Only text, no ops list');

  const codes = { constructPath: 1, rectangle: 2, image: 3, jpeg: 4 };
  const broken: PdfDocument = {
    numPages: 1,
    ops: codes,
    async getPage() {
      return {
        async getTextContent() {
          return { items: [item('Broken ops arguments still render text fine.', 12, 0, 700)] };
        },
        async getAnnotations() {
          return [{ subtype: 'Link', url: 'https://example.com' }];
        },
        async getOperatorList() {
          return {
            fnArray: [codes.constructPath, codes.constructPath, codes.constructPath],
            argsArray: [[], [[codes.rectangle], [0, 0, 0, 0]], [[codes.rectangle], [0, 0]], [7]],
          };
        },
      };
    },
  };
  const result = await createPdfImporter({
    readBytes: async () => new Uint8Array(),
    getDocument: async () => broken,
  }).import({ path: 'a.pdf', sha256: 's', originalPath: 'a' });
  expect(result.markdown).toContain('Broken ops arguments');
});

test('预检真实夹具：文本层走内置，空白/扫描件与两栏复杂版面走 MinerU', async () => {
  const text = await importer.preflight({
    path: `${fixtures}/pdf/text-layer.pdf`,
    sha256: 'sha',
    originalPath: `${fixtures}/pdf/text-layer.pdf`,
  });
  expect(text.recommended).toBe('builtin');
  expect(text.reason).toBe('text-layer');
  expect(text.textPages).toBeGreaterThan(0);

  const scanned = await importer.preflight({
    path: `${fixtures}/pdf/scanned.pdf`,
    sha256: 'sha',
    originalPath: `${fixtures}/pdf/scanned.pdf`,
  });
  expect(scanned.recommended).toBe('mineru');
  expect(scanned.reason).toBe('empty-document');
  expect(scanned.emptyPages).toBe(scanned.pages);

  const columns = await importer.preflight({
    path: `${fixtures}/pdf/two-column.pdf`,
    sha256: 'sha',
    originalPath: `${fixtures}/pdf/two-column.pdf`,
  });
  expect(columns.multiColumnPages).toBeGreaterThan(0);
});

test('预检统计图片页、规则线表格，并把读取失败的页记为不可读', async () => {
  const codes = { constructPath: 1, rectangle: 2, image: 3, jpeg: 4 };
  const doc: PdfDocument = {
    numPages: 3,
    ops: codes,
    async getPage(pageNumber) {
      if (pageNumber === 3) throw new Error('page broken');
      if (pageNumber === 1) {
        return {
          async getTextContent() {
            return { items: [item('Text page long enough to count as text layer.', 12, 0, 700)] };
          },
          async getOperatorList() {
            return { fnArray: [codes.image], argsArray: [[]] };
          },
        };
      }
      return {
        async getTextContent() {
          return { items: [] };
        },
        async getOperatorList() {
          return { fnArray: [codes.jpeg], argsArray: [[]] };
        },
      };
    },
  };
  const result = await createPdfImporter({
    readBytes: async () => new Uint8Array(),
    getDocument: async () => doc,
  }).preflight({ path: 'a.pdf', sha256: 's', originalPath: 'a.pdf' });

  expect(result.recommended).toBe('mineru');
  expect(result.reason).toBe('unreadable');
  expect(result.unreadablePages).toBe(1);
  expect(result.imagePages).toBe(2);
  expect(result.scannedPages).toBe(1);
  expect(result.pageRoutes).toEqual(['builtin', 'mineru', 'builtin']);
});

test('加密 PDF 预检标记 encrypted，导入时给出可操作的 IMPORT_PARSE_FAILED', async () => {
  const passwordError = Object.assign(new Error('Password required'), {
    name: 'PasswordException',
  });
  const locked = createPdfImporter({
    readBytes: async () => new Uint8Array(),
    getDocument: async () => {
      throw passwordError;
    },
  });

  await expect(
    locked.preflight({ path: 'a.pdf', sha256: 's', originalPath: 'a.pdf' }),
  ).resolves.toMatchObject({ encrypted: true, recommended: 'builtin', reason: 'encrypted' });
  await expect(
    locked.import({ path: 'a.pdf', sha256: 's', originalPath: 'a.pdf' }),
  ).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
    message: expect.stringContaining('password-protected'),
  });
});
