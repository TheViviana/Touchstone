import { analyzePdfPreflight } from '@kernel';
import type { Importer } from '@ports';
import { expect, test, vi } from 'vitest';
import { createBuiltinPdfEngine } from './pdf-builtin-engine';

function fakeImporter(): Importer {
  return {
    kind: 'pdf',
    supports: (path) => path.endsWith('.pdf'),
    import: vi.fn(async () => ({
      title: '报告',
      markdown: '# 报告\n\n正文\n',
      source: {
        chars: 4,
        headings: 1,
        links: 0,
        images: 0,
        tables: 0,
        tableRows: 0,
        tableCells: 0,
        footnotes: 0,
      },
      assets: [],
      warnings: ['1 页无文本层，已跳过'],
      unmeasured: [{ metric: 'images', reason: 'unreachable' } as const],
      limitations: [{ metric: 'tables', detail: 'PDF 表格结构未还原' } as const],
      parser: { id: 'pdf', version: '2.0.0' },
    })),
  };
}

test('内置引擎委托导入器：块为空、引擎记 builtin、缺口原样透传', async () => {
  const engine = createBuiltinPdfEngine(fakeImporter());

  const result = await engine.parse({ path: 'inbox/originals/a.pdf', sha256: 'sha' });

  expect(result).toMatchObject({
    markdown: '# 报告\n\n正文\n',
    blocks: [],
    source: { chars: 4, headings: 1 },
    warnings: ['1 页无文本层，已跳过'],
    engine: { id: 'builtin', version: '2.0.0' },
  });
  expect(result.unmeasured).toEqual([{ metric: 'images', reason: 'unreachable' }]);
  expect(result.limitations).toEqual([{ metric: 'tables', detail: 'PDF 表格结构未还原' }]);
});

test('内置引擎永远可用，版本与解析器一致', async () => {
  const engine = createBuiltinPdfEngine(fakeImporter());

  expect(engine.id).toBe('builtin');
  expect(await engine.isAvailable()).toEqual({ available: true, version: '2.0.0' });
});

test('导入器缺失版本与缺口字段时回落到解析器版本与空数组', async () => {
  const importer: Importer = {
    kind: 'pdf',
    supports: () => true,
    import: async () => ({
      title: '无版本',
      markdown: '正文',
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
      parser: { id: 'pdf', version: '' },
    }),
  };

  const engine = createBuiltinPdfEngine(importer);
  const result = await engine.parse({ path: 'a.pdf', sha256: 'sha' });

  expect(result.engine).toEqual({ id: 'builtin', version: '2.0.0' });
  expect(result.limitations).toEqual([]);
  expect(result.unmeasured).toEqual([]);
});

test('导入器提供预检时引擎透出，未提供时不暴露 preflight', async () => {
  const preflight = analyzePdfPreflight({
    pages: [{ page: 1, chars: 200, images: 0 }],
  });
  const withPreflight = createBuiltinPdfEngine({
    ...fakeImporter(),
    preflight: async () => preflight,
  });
  expect(await withPreflight.preflight?.({ path: 'a.pdf', sha256: 'sha' })).toEqual(preflight);

  const plain = createBuiltinPdfEngine(fakeImporter());
  expect('preflight' in plain).toBe(false);
});
