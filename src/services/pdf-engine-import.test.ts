import { expect, test } from 'vitest';
import type { PdfEngineResult, PdfParseEngine } from '@ports';
import {
  engineOf,
  importResultFromEngine,
  parsePdfWithEngine,
  titleFromMarkdown,
} from './pdf-engine-import';

const SOURCE = 'inbox/originals/a.pdf';

function engineResult(over: Partial<PdfEngineResult> = {}): PdfEngineResult {
  return {
    markdown: '# 报告\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n',
    blocks: [],
    assets: [],
    source: {
      chars: 8,
      headings: 1,
      links: 0,
      images: 0,
      tables: 1,
      tableRows: 1,
      tableCells: 4,
      footnotes: 0,
    },
    warnings: [],
    limitations: [],
    unmeasured: [],
    engine: { id: 'builtin', version: '2.0.0' },
    ...over,
  };
}

function engine(
  id: 'builtin' | 'mineru',
  parse: () => Promise<PdfEngineResult>,
  availability: { available: boolean; version?: string; reason?: string } = {
    available: true,
    version: '2.1.0',
  },
): PdfParseEngine {
  return { id, isAvailable: async () => availability, parse };
}

test('引擎 unresolvedRefs 原样带入导入结果；为空时不写字段', async () => {
  const input = { originalPath: '/Users/reader/原件.pdf' };
  const withRefs = importResultFromEngine(
    engineResult({ unresolvedRefs: ['images/missing.png'] }),
    input,
  );
  expect(withRefs.unresolvedRefs).toEqual(['images/missing.png']);
  const without = importResultFromEngine(engineResult(), input);
  expect('unresolvedRefs' in without).toBe(false);
});

test('builtin 档只调内置引擎，解析器记 pdf', async () => {
  const builtin = engine('builtin', async () => engineResult());
  const mineru = engine('mineru', async () => {
    throw new Error('builtin 档不得调用外部引擎');
  });

  const result = await parsePdfWithEngine({
    path: SOURCE,
    sha256: 'sha',
    originalPath: '/Users/reader/原件.pdf',
    selection: { mode: 'builtin', builtin, mineru },
  });

  expect(result.parser).toEqual({ id: 'pdf', version: '2.0.0' });
  expect(result.title).toBe('报告');
  expect(result.warnings).toEqual([]);
});

test('auto 档探测通过就用 MinerU，不写回退 warning', async () => {
  const builtin = engine('builtin', async () => engineResult());
  const mineru = engine('mineru', async () =>
    engineResult({
      engine: { id: 'mineru', version: '2.1.0', mode: 'pipeline' },
      unmeasured: [{ metric: 'links', reason: 'unreachable' }],
    }),
  );

  const result = await parsePdfWithEngine({
    path: SOURCE,
    sha256: 'sha',
    originalPath: '/Users/reader/原件.pdf',
    selection: { mode: 'auto', builtin, mineru },
  });

  expect(result.parser).toEqual({ id: 'mineru', version: '2.1.0', mode: 'pipeline' });
  expect(result.unmeasured).toEqual([{ metric: 'links', reason: 'unreachable' }]);
  expect(result.warnings).toEqual([]);
});

test('auto 档 MinerU 不可用或解析失败都回退内置并写原因', async () => {
  const builtin = engine('builtin', async () => engineResult());

  const unavailable = await parsePdfWithEngine({
    path: SOURCE,
    sha256: 'sha',
    originalPath: '/Users/reader/原件.pdf',
    selection: {
      mode: 'auto',
      builtin,
      mineru: engine('mineru', async () => engineResult(), {
        available: false,
        reason: '未找到 mineru-kit / mineru',
      }),
    },
  });
  expect(unavailable.parser).toEqual({ id: 'pdf', version: '2.0.0' });
  expect(unavailable.warnings.join('\n')).toContain('未找到 mineru-kit');

  const crashed = await parsePdfWithEngine({
    path: SOURCE,
    sha256: 'sha',
    originalPath: '/Users/reader/原件.pdf',
    selection: {
      mode: 'auto',
      builtin,
      mineru: engine('mineru', async () => {
        throw new Error('解析崩溃');
      }),
    },
  });
  expect(crashed.parser.id).toBe('pdf');
  expect(crashed.warnings.join('\n')).toContain('解析崩溃');
});

test('mineru 档不可用或未配置时直接报错，不偷偷换引擎', async () => {
  const builtin = engine('builtin', async () => engineResult());

  await expect(
    parsePdfWithEngine({
      path: SOURCE,
      sha256: 'sha',
      originalPath: '/Users/reader/原件.pdf',
      selection: {
        mode: 'mineru',
        builtin,
        mineru: engine('mineru', async () => engineResult(), {
          available: false,
          reason: 'MinerU 3.0.0 超出支持区间',
        }),
      },
    }),
  ).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
    message: expect.stringContaining('超出支持区间'),
  });

  await expect(
    parsePdfWithEngine({
      path: SOURCE,
      sha256: 'sha',
      originalPath: '/Users/reader/原件.pdf',
      selection: { mode: 'mineru', builtin },
    }),
  ).rejects.toMatchObject({
    code: 'IMPORT_PARSE_FAILED',
    message: expect.stringContaining('未配置外部 PDF 引擎'),
  });
});

test('mineru 档解析失败原样抛出 IMPORT_PARSE_FAILED', async () => {
  await expect(
    parsePdfWithEngine({
      path: SOURCE,
      sha256: 'sha',
      originalPath: '/Users/reader/原件.pdf',
      selection: {
        mode: 'mineru',
        builtin: engine('builtin', async () => engineResult()),
        mineru: engine('mineru', async () => {
          throw new Error('MinerU 解析失败（退出码 2）');
        }),
      },
    }),
  ).rejects.toMatchObject({ code: 'IMPORT_PARSE_FAILED' });
});

test('页眉页脚转删除块：记页号与坐标，标题缺 ATX 时退回文件名', () => {
  const result = importResultFromEngine(
    engineResult({
      markdown: '正文\n',
      blocks: [
        { page: 2, bbox: [0, 0, 10, 10], type: 'header', text: '页眉' },
        { page: 2, bbox: [0, 700, 10, 710], type: 'footer', text: '2' },
      ],
    }),
    { originalPath: '/Users/reader/报告.pdf' },
  );

  expect(result.title).toBe('报告');
  expect(result.removedBlocks).toEqual([
    expect.objectContaining({
      kind: 'header',
      text: '页眉',
      page: 2,
      bbox: [0, 0, 10, 10],
      confirmed: false,
    }),
    expect.objectContaining({ kind: 'footer', text: '2', page: 2, confirmed: false }),
  ]);
});

test('报告引擎标识与解析器一一对应', () => {
  expect(engineOf({ id: 'pdf', version: '2.0.0' })).toEqual({ id: 'builtin', version: '2.0.0' });
  expect(engineOf({ id: 'mineru', version: '2.1.0', mode: 'pipeline' })).toEqual({
    id: 'mineru',
    version: '2.1.0',
    mode: 'pipeline',
  });
  expect(titleFromMarkdown('没有标题', '/a/b.md')).toBe('b');
  expect(titleFromMarkdown('## 二级\n', '/a/b.md')).toBe('二级');
});

test('auto 档 MinerU 正文明显缩水时回退内置并写原因', async () => {
  const builtin = engine('builtin', async () =>
    engineResult({ markdown: '# 完整报告\n\n' + '正文内容'.repeat(40) + '\n' }),
  );
  const mineru = engine('mineru', async () =>
    engineResult({
      markdown: '# 残页\n\n只剩一句话\n',
      engine: { id: 'mineru', version: '2.1.0', mode: 'standard/ocr' },
    }),
  );

  const result = await parsePdfWithEngine({
    path: SOURCE,
    sha256: 'sha',
    originalPath: '/Users/reader/原件.pdf',
    selection: { mode: 'auto', builtin, mineru },
  });

  expect(result.parser).toEqual({ id: 'pdf', version: '2.0.0' });
  expect(result.title).toBe('完整报告');
  expect(result.warnings.join('\n')).toContain('已回退内置解析');
});

test('auto 档内置对照解析失败时保留 MinerU 结果，不额外报错', async () => {
  const builtin = engine('builtin', async () => {
    throw new Error('内置解析失败');
  });
  const mineru = engine('mineru', async () =>
    engineResult({
      markdown: '# MinerU 报告\n\n正文完整\n',
      engine: { id: 'mineru', version: '2.1.0', mode: 'standard/ocr' },
    }),
  );

  const result = await parsePdfWithEngine({
    path: SOURCE,
    sha256: 'sha',
    originalPath: '/Users/reader/原件.pdf',
    selection: { mode: 'auto', builtin, mineru },
  });

  expect(result.parser).toEqual({ id: 'mineru', version: '2.1.0', mode: 'standard/ocr' });
  expect(result.warnings).toEqual([]);
});

test('English：引擎回退提示与删除块原因随 locale 输出', async () => {
  const builtin = engine('builtin', async () => engineResult());
  const result = await parsePdfWithEngine({
    path: SOURCE,
    sha256: 'sha',
    originalPath: '/Users/reader/report.pdf',
    selection: { mode: 'auto', builtin },
    locale: 'en',
  });

  expect(result.warnings.join('\n')).toContain(
    'No external PDF engine (MinerU) is configured; fell back to the built-in parser',
  );
  const removed = importResultFromEngine(
    engineResult({
      blocks: [{ page: 1, bbox: [0, 0, 1, 1], type: 'header', text: 'Header' }],
    }),
    { originalPath: '/Users/reader/report.pdf', locale: 'en' },
  );
  expect(removed.removedBlocks?.[0]?.reason).toBe(
    'Headers and footers are excluded from the body (engine blocks)',
  );
});
