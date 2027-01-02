import { expect, test } from 'vitest';
import type { PdfPageSignal } from './pdf-preflight';
import { analyzePdfPreflight } from './pdf-preflight';

function page(over: Partial<PdfPageSignal> = {}): PdfPageSignal {
  return { page: 1, chars: 200, images: 0, ...over };
}

test('文本层充足的 PDF 推荐内置解析，并给出逐页路由与指标', () => {
  const result = analyzePdfPreflight({
    pages: [
      page({ page: 1, chars: 200, images: 1 }),
      page({ page: 2, chars: 120, multiColumn: true }),
    ],
  });
  expect(result.recommended).toBe('builtin');
  expect(result.reason).toBe('text-layer');
  expect(result.pages).toBe(2);
  expect(result.textPages).toBe(2);
  expect(result.scannedPages).toBe(0);
  expect(result.emptyPages).toBe(0);
  expect(result.textChars).toBe(320);
  expect(result.charsPerPage).toBe(160);
  expect(result.imagePages).toBe(1);
  expect(result.multiColumnPages).toBe(1);
  expect(result.complexPages).toBe(1);
  expect(result.complexRatio).toBe(0.5);
  expect(result.pageRoutes).toEqual(['builtin', 'builtin']);
});

test('纯扫描件或空白文档推荐 MinerU，并区分扫描页与空页', () => {
  const scanned = analyzePdfPreflight({
    pages: [page({ page: 1, chars: 0, images: 1 }), page({ page: 2, chars: 5, images: 1 })],
  });
  expect(scanned.recommended).toBe('mineru');
  expect(scanned.reason).toBe('scanned-document');
  expect(scanned.scannedPages).toBe(2);
  expect(scanned.scannedRatio).toBe(1);
  expect(scanned.pageRoutes).toEqual(['mineru', 'mineru']);

  const empty = analyzePdfPreflight({
    pages: [page({ page: 1, chars: 0, images: 0 })],
  });
  expect(empty.recommended).toBe('mineru');
  expect(empty.reason).toBe('empty-document');
  expect(empty.emptyPages).toBe(1);
  expect(empty.pageRoutes).toEqual(['builtin']);

  const noPages = analyzePdfPreflight({ pages: [] });
  expect(noPages.recommended).toBe('mineru');
  expect(noPages.reason).toBe('empty-document');
  expect(noPages.scannedRatio).toBe(0);
  expect(noPages.charsPerPage).toBe(0);
});

test('混合扫描页达到 10% 阈值时整书交给 MinerU', () => {
  const pages = Array.from({ length: 10 }, (_, index) =>
    index === 9 ? page({ page: index + 1, chars: 0, images: 1 }) : page({ page: index + 1 }),
  );
  const result = analyzePdfPreflight({ pages });
  expect(result.recommended).toBe('mineru');
  expect(result.reason).toBe('mixed-scan');
  expect(result.scannedRatio).toBeCloseTo(0.1);
  expect(result.pageRoutes.at(-1)).toBe('mineru');
});

test('少量扫描页未达阈值时仍走内置，逐页路由标出扫描页', () => {
  const pages = Array.from({ length: 20 }, (_, index) =>
    index === 0 ? page({ page: index + 1, chars: 0, images: 1 }) : page({ page: index + 1 }),
  );
  const result = analyzePdfPreflight({ pages });
  expect(result.recommended).toBe('builtin');
  expect(result.reason).toBe('text-layer');
  expect(result.scannedPages).toBe(1);
  expect(result.pageRoutes[0]).toBe('mineru');
});

test('文本层过稀、多栏/表格页过半、不可读页分别推荐 MinerU', () => {
  const sparse = analyzePdfPreflight({
    pages: [page({ chars: 20 }), page({ chars: 30 })],
  });
  expect(sparse.recommended).toBe('mineru');
  expect(sparse.reason).toBe('sparse-text');
  expect(sparse.charsPerPage).toBe(25);

  const complex = analyzePdfPreflight({
    pages: [
      page({ page: 1, table: true }),
      page({ page: 2, multiColumn: true }),
      page({ page: 3 }),
    ],
  });
  expect(complex.recommended).toBe('mineru');
  expect(complex.reason).toBe('complex-layout');
  expect(complex.tablePages).toBe(1);
  expect(complex.multiColumnPages).toBe(1);
  expect(complex.complexPages).toBe(2);
  expect(complex.complexRatio).toBeCloseTo(2 / 3);

  const unreadable = analyzePdfPreflight({
    pages: [page(), page({ page: 2, chars: 0 })],
    unreadablePages: [2],
  });
  expect(unreadable.recommended).toBe('mineru');
  expect(unreadable.reason).toBe('unreadable');
  expect(unreadable.unreadablePages).toBe(1);
});

test('加密 PDF 不进入路由，显式标记 encrypted', () => {
  const result = analyzePdfPreflight({ pages: [], encrypted: true });
  expect(result.recommended).toBe('builtin');
  expect(result.reason).toBe('encrypted');
  expect(result.encrypted).toBe(true);
});
