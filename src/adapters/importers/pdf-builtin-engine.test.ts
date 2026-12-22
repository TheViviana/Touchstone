import { expect, test, vi } from 'vitest';
import type { Importer } from '@ports';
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
