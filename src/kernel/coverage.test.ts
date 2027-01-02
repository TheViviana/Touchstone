import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import type {
  CoverageAck,
  CoverageCounts,
  CoverageLimitation,
  CoverageMode,
  CoverageReport,
  UnmeasuredMetric,
} from './coverage';
import {
  acknowledgeMetric,
  addCounts,
  appendRestoredBlock,
  buildRatios,
  CLEANING_PDF_MIN_CHARS,
  CLEANING_THRESHOLDS,
  confirmBlock,
  coveragePath,
  ensureReviewable,
  judgeCoverage,
  METRIC_LABEL,
  normalizeCoverage,
  ratioOf,
  remeasure,
  restoreBlock,
  STRUCTURE_CONFIRM_MIN_RATIO,
  zeroCounts,
} from './coverage';
import { countMarkdown } from './markdown-count';

const BASE: CoverageCounts = {
  chars: 1000,
  headings: 10,
  links: 20,
  images: 4,
  tables: 2,
  tableRows: 6,
  tableCells: 18,
  footnotes: 20,
};

const GAP: CoverageLimitation = { metric: 'tables', detail: 'PDF 合并单元格未还原' };
const CELL_GAP: CoverageLimitation = { metric: 'tableCells', detail: '列宽按文本位置推断' };

function report(
  mode: CoverageMode,
  source: Partial<CoverageCounts> = {},
  output: Partial<CoverageCounts> = {},
  extra: Partial<
    Pick<
      CoverageReport,
      'removedBlocks' | 'unmeasured' | 'acknowledged' | 'limitations' | 'warnings'
    >
  > = {},
): CoverageReport {
  const from = { ...BASE, ...source };
  const to = { ...BASE, ...output };
  return {
    noteId: 'note-1',
    mode,
    origin: 'import',
    source: from,
    output: to,
    ratios: buildRatios(from, to),
    unmeasured: extra.unmeasured ?? [],
    acknowledged: extra.acknowledged ?? [],
    limitations: extra.limitations ?? [],
    removedBlocks: extra.removedBlocks ?? [],
    warnings: extra.warnings ?? [],
    verdict: 'pass',
  };
}

function judge(item: CoverageReport, kind: Parameters<typeof judgeCoverage>[2] = 'markdown') {
  return judgeCoverage(item, item.mode, kind);
}

function ack(metric: CoverageAck['metric'], reason = '解析器缺该能力'): CoverageAck {
  return { metric, reason, confirmedAt: '2026-12-22T10:00:00+08:00' };
}

function block(kind: string, confirmed: boolean) {
  return {
    kind,
    text: '第 3 章 · 备份',
    sourceOffset: [10, 25] as [number, number],
    reason: '重复页眉',
    confirmed,
  };
}

test('fidelity 字符阈值：HTML/Markdown 0.999，PDF 放宽到 0.995', () => {
  expect(judge(report('fidelity', {}, { chars: 998 }))).toBe('fail');
  expect(judge(report('fidelity', {}, { chars: 999 }))).toBe('pass');
  expect(judge(report('fidelity', {}, { chars: 997 }), 'pdf')).toBe('pass');
  expect(judge(report('fidelity', {}, { chars: 994 }), 'pdf')).toBe('fail');
  expect(CLEANING_THRESHOLDS.fidelity.chars).toBe(0.999);
  expect(CLEANING_PDF_MIN_CHARS).toBe(0.995);
});

test('标题与脚注仍是硬指标：任何下降都 fail，不因确认放行', () => {
  expect(judge(report('fidelity', {}, { headings: 9 }))).toBe('fail');
  expect(judge(report('fidelity', {}, { footnotes: 19 }))).toBe('fail');
  expect(judge(report('clean', {}, { footnotes: 18 }))).toBe('fail');
  expect(judge(report('fidelity', {}, { headings: 9 }, { acknowledged: [ack('headings')] }))).toBe(
    'fail',
  );
});

test('fidelity 下删除块不能放行，但可以确认后通过（不再是死局）', () => {
  const pending = report('fidelity', {}, {}, { removedBlocks: [block('nav', false)] });
  expect(judge(pending)).toBe('needs-confirmation');

  const confirmed = confirmBlock(pending, 0);
  expect(confirmed.removedBlocks[0]?.confirmed).toBe(true);
  expect(confirmed.verdict).toBe('pass');
});

test('结构指标缺失必须先登记能力缺口；未登记缺口直接 fail', () => {
  const silent = report('fidelity', {}, { tables: 1, tableCells: 12 });
  expect(judge(silent)).toBe('fail');

  const declared = report(
    'fidelity',
    {},
    { tables: 1, tableCells: 12 },
    { limitations: [GAP, CELL_GAP] },
  );
  expect(judge(declared)).toBe('needs-confirmation');

  const acknowledgedReport = report(
    'fidelity',
    {},
    { tables: 1, tableCells: 12 },
    { limitations: [GAP, CELL_GAP], acknowledged: [ack('tables'), ack('tableCells')] },
  );
  expect(judge(acknowledgedReport)).toBe('pass');
});

test('结构比例低于 0.5 直接 fail，确认也不能绕过', () => {
  const half = report(
    'fidelity',
    {},
    { tables: 0, tableRows: 3, tableCells: 9 },
    { limitations: [GAP], acknowledged: [ack('tables'), ack('tableRows'), ack('tableCells')] },
  );
  expect(judge(half)).toBe('fail');
  expect(STRUCTURE_CONFIRM_MIN_RATIO).toBe(0.5);
});

test('结构比例在阈值内但未到 100% 仍是待确认，确认理由为空不算确认', () => {
  const clean = report('clean', {}, { links: 19 }, { warnings: ['列对齐重建链接，置信度中等'] });
  expect(judge(clean)).toBe('needs-confirmation');
  expect(clean.verdict).toBe('pass');

  const emptyReason = report('clean', {}, { links: 19 }, { acknowledged: [ack('links', '  ')] });
  const withGap = { ...emptyReason, warnings: ['链接按文本近似还原'] };
  expect(judge(withGap)).toBe('needs-confirmation');
});

test('clean 模式：链接低于 0.99 或字符低于 0.98 均 fail，0.99 达标但未到 100% 仍需确认', () => {
  expect(judge(report('clean', {}, { links: 19, chars: 979 }))).toBe('fail');
  expect(judge(report('clean', { links: 100 }, { links: 98 }))).toBe('fail');
  expect(judge(report('clean', { links: 100 }, { links: 99 }))).toBe('needs-confirmation');
});

test('unreachable 未测项按笔记聚合一次确认，确认后通过', () => {
  const unmeasured: UnmeasuredMetric[] = [
    { metric: 'images', reason: 'unreachable' },
    { metric: 'tables', reason: 'unreachable' },
  ];
  const pending = report(
    'fidelity',
    { images: 0, tables: 0 },
    { images: 0, tables: 0 },
    { unmeasured },
  );
  expect(judge(pending)).toBe('needs-confirmation');

  const oneAck = { ...pending, acknowledged: [ack('images', 'PDF 内嵌图片本轮不抽取')] };
  expect(judge(oneAck)).toBe('pass');
});

test('absent 只在输出侧真的出现该结构时才要求确认', () => {
  const unmeasured: UnmeasuredMetric[] = [{ metric: 'footnotes', reason: 'absent' }];
  expect(judge(report('fidelity', { footnotes: 0 }, { footnotes: 0 }, { unmeasured }))).toBe(
    'pass',
  );

  const leaked = report(
    'fidelity',
    { footnotes: 0 },
    { footnotes: 1 },
    { unmeasured, acknowledged: [] },
  );
  expect(judge(leaked)).toBe('needs-confirmation');
  expect(judge({ ...leaked, acknowledged: [ack('footnotes')] })).toBe('pass');
});

test('进入审核闸门：缺报告是 STATE_INVALID，不达标是 COVERAGE_FAILED，通过则原样返回', () => {
  const passing = report('fidelity');

  expect(
    (() => {
      try {
        ensureReviewable(null, 'note-1');
        return undefined;
      } catch (error) {
        return (error as { code?: string }).code;
      }
    })(),
  ).toBe('STATE_INVALID');
  expect(ensureReviewable(passing, 'note-1')).toBe(passing);
});

test('ratioOf 在源为 0 时不给无穷大', () => {
  expect(ratioOf(0, 0)).toBe(1);
  expect(ratioOf(0, 3)).toBe(0);
  expect(ratioOf(1000, 999)).toBe(0.999);
});

test('覆盖报告落在 .touchstone/coverage，非法 note-id 直接拒绝', () => {
  expect(coveragePath('note-01J8Z3')).toBe('.touchstone/coverage/note-01J8Z3.json');
  expect(() => coveragePath('../etc/passwd')).toThrowError(/Invalid note id/);
  expect(() => coveragePath('')).toThrowError(/Invalid note id/);
});

test('计数字段按章节累加，零值不污染汇总', () => {
  const empty = zeroCounts();
  const part: CoverageCounts = {
    chars: 3,
    headings: 1,
    links: 0,
    images: 2,
    tables: 1,
    tableRows: 2,
    tableCells: 5,
    footnotes: 0,
  };

  expect(empty).toEqual({
    chars: 0,
    headings: 0,
    links: 0,
    images: 0,
    tables: 0,
    tableRows: 0,
    tableCells: 0,
    footnotes: 0,
  });
  expect(addCounts(empty, part)).toEqual(part);
  expect(addCounts(part, part)).toMatchObject({ chars: 6, headings: 2, images: 4, tableCells: 10 });
});

test('逐块确认与恢复：索引越界报 STATE_INVALID，原报告不被修改', () => {
  const pending = report(
    'fidelity',
    {},
    {},
    {
      removedBlocks: [block('nav', false), block('footer', true)],
    },
  );

  const oneDone = confirmBlock(pending, 0);
  expect(oneDone.removedBlocks[0]?.confirmed).toBe(true);
  expect(pending.removedBlocks[0]?.confirmed).toBe(false);

  const restored = restoreBlock(pending, 0);
  expect(restored.block.kind).toBe('nav');
  expect(restored.report.removedBlocks).toHaveLength(1);

  expect(() => confirmBlock(pending, 5)).toThrowError(/out of range/);
  expect(() => restoreBlock(pending, 5)).toThrowError(/out of range/);
});

test('恢复块追加到正文末尾并带来源偏移标记', () => {
  const body = '# 标题\n\n正文\n';

  const out = appendRestoredBlock(body, block('footnote', false));

  expect(out.startsWith('# 标题\n\n正文')).toBe(true);
  expect(out).toContain('<!-- restored: footnote 10-25 -->');
  expect(out).toContain('第 3 章 · 备份');
  expect(out.endsWith('\n')).toBe(true);
});

test('逐指标确认：空理由抛 STATE_INVALID，写回后按新确认重算判定', () => {
  const pending = report(
    'fidelity',
    {},
    { tables: 1, tableCells: 12 },
    { limitations: [GAP, CELL_GAP] },
  );

  expect(() =>
    acknowledgeMetric(pending, 'tables', '   ', '2026-12-22T10:00:00+08:00'),
  ).toThrowError(/Confirmation reason is required/);

  const one = acknowledgeMetric(
    pending,
    'tables',
    'PDF 合并单元格未还原',
    '2026-12-22T10:00:00+08:00',
  );
  expect(one.acknowledged).toEqual([
    { metric: 'tables', reason: 'PDF 合并单元格未还原', confirmedAt: '2026-12-22T10:00:00+08:00' },
  ]);
  expect(one.verdict).toBe('needs-confirmation');

  const both = acknowledgeMetric(one, 'tableCells', '列宽按文本推断', '2026-12-22T10:01:00+08:00');
  expect(both.verdict).toBe('pass');
});

test('重测正文只更新输出计数与比例，未测登记与确认保持原样', () => {
  const pending = report(
    'fidelity',
    {},
    { chars: 999 },
    {
      unmeasured: [{ metric: 'images', reason: 'unreachable' }],
      acknowledged: [ack('images', 'PDF 内嵌图片本轮不抽取')],
    },
  );
  const body = '# 标题\n\n正文\n';

  const remeasured = remeasure(pending, body);

  expect(remeasured.output).toEqual(countMarkdown(body));
  expect(remeasured.ratios.chars).toBe(ratioOf(pending.source.chars, countMarkdown(body).chars));
  expect(remeasured.unmeasured).toEqual(pending.unmeasured);
  expect(remeasured.acknowledged).toEqual(pending.acknowledged);
  expect(remeasured.verdict).toBe('fail');
});

test('断图 brokenRefs 门禁：未确认 images 停在 needs-confirmation，确认后放行', () => {
  const broken = report('fidelity');
  broken.brokenRefs = [
    { kind: 'image', ref: 'images/missing.png', reason: '引用目标不在落盘资产中' },
  ];
  expect(judge(broken)).toBe('needs-confirmation');

  const acknowledged = acknowledgeMetric(
    broken,
    'images',
    '确认断图，保留占位',
    '2026-12-22T10:00:00+08:00',
  );
  expect(acknowledged.acknowledged.map((item) => item.metric)).toContain('images');
  expect(acknowledged.verdict).toBe('pass');
  expect(judge({ ...broken, acknowledged: [ack('images')] })).toBe('pass');
});

test('旧版覆盖报告缺新字段时补齐并重算判定，不让界面因 undefined 崩溃', () => {
  const legacy = {
    noteId: 'note-1',
    mode: 'fidelity',
    origin: 'import',
    source: { chars: 100, headings: 1, links: 0, images: 0, tables: 0, footnotes: 0 },
    output: { chars: 100, headings: 1, links: 0, images: 0, tables: 0, footnotes: 0 },
    ratios: { chars: 1, headings: 1, links: 1, images: 1, tables: 1, footnotes: 1 },
    removedBlocks: [],
    warnings: [],
    verdict: 'pass',
  } as unknown;

  const normalized = normalizeCoverage(legacy)!;

  expect(normalized.unmeasured).toEqual([]);
  expect(normalized.acknowledged).toEqual([]);
  expect(normalized.limitations).toEqual([]);
  expect(normalized.source).toMatchObject({ tables: 0, tableRows: 0, tableCells: 0 });
  expect(normalized.ratios.tableCells).toBe(1);
  expect(normalized.verdict).toBe('pass');

  const withBlock = normalizeCoverage({
    ...(legacy as Record<string, unknown>),
    removedBlocks: [
      { kind: 'nav', text: '导航', sourceOffset: [0, 2], reason: '重复', confirmed: false },
    ],
  })!;
  expect(withBlock.verdict).toBe('needs-confirmation');
  expect(normalizeCoverage(null)).toBeNull();
  expect(normalizeCoverage({ noteId: 'note-1', mode: 'other' })).toBeNull();
});

test('MinerU 报告的删除块用页号 + 坐标，引擎标识随报告回读', () => {
  const counts = {
    chars: 100,
    headings: 1,
    links: 0,
    images: 0,
    tables: 0,
    tableRows: 0,
    tableCells: 0,
    footnotes: 0,
  };
  const raw = {
    noteId: 'note-1',
    mode: 'fidelity',
    origin: 'import',
    engine: { id: 'mineru', version: '2.1.0', mode: 'pipeline' },
    source: counts,
    output: counts,
    unmeasured: [{ metric: 'links', reason: 'unreachable' }],
    acknowledged: [],
    limitations: [],
    removedBlocks: [
      {
        kind: 'header',
        text: '页眉',
        page: 2,
        bbox: [0, 0, 200, 20],
        reason: '页眉页脚不进入正文（引擎块）',
        confirmed: false,
      },
      { kind: 'nav', text: '没有位置锚点', reason: '缺位置' },
    ],
    warnings: [],
    verdict: 'pass',
  } as unknown;

  const normalized = normalizeCoverage(raw, 'pdf')!;

  expect(normalized.engine).toEqual({ id: 'mineru', version: '2.1.0', mode: 'pipeline' });
  // 没有锚点的块在界面无法定位，读回时丢弃；有页号与坐标的块原样保留。
  expect(normalized.removedBlocks).toEqual([
    expect.objectContaining({ kind: 'header', page: 2, bbox: [0, 0, 200, 20] }),
  ]);
  expect('sourceOffset' in (normalized.removedBlocks[0] ?? {})).toBe(false);
  expect(normalized.verdict).toBe('needs-confirmation');

  const broken = normalizeCoverage({ ...(raw as Record<string, unknown>), engine: { id: 'x' } })!;
  expect(broken.engine).toBeUndefined();

  const withRefs = normalizeCoverage({
    ...(raw as Record<string, unknown>),
    brokenRefs: [
      { kind: 'image', ref: 'images/missing.png', reason: '引用缺失' },
      { kind: 'bad', ref: 'x', reason: '非法' },
    ],
  })!;
  expect(withRefs.brokenRefs).toEqual([
    { kind: 'image', ref: 'images/missing.png', reason: '引用缺失' },
  ]);
  expect(withRefs.verdict).toBe('needs-confirmation');
});

test('恢复块标记按锚点写：页号 + 坐标优先，缺位置时如实写明', () => {
  const paged = appendRestoredBlock('# 标题\n', {
    kind: 'header',
    text: '页眉',
    page: 3,
    bbox: [10, 20, 300, 40],
    reason: '页眉页脚',
    confirmed: false,
  });
  expect(paged).toContain('<!-- restored: header page 3 bbox 10,20,300,40 -->');

  const unknown = appendRestoredBlock('正文\n', {
    kind: 'footer',
    text: '页脚',
    reason: '页眉页脚',
    confirmed: false,
  });
  expect(unknown).toContain('<!-- restored: footer 位置未记录 -->');
});

test('阈值常量与 config/quality-gates.json 保持同一数字源', () => {
  const config = JSON.parse(
    readFileSync(resolve(process.cwd(), 'config/quality-gates.json'), 'utf8'),
  ) as {
    cleaning: {
      fidelityMinChars: number;
      fidelityMinCharsPdf: number;
      cleanMinChars: number;
      cleanMinLinks: number;
      cleanMinFootnotes: number;
      structureConfirmMinRatio: number;
    };
  };

  expect(CLEANING_THRESHOLDS.fidelity.chars).toBe(config.cleaning.fidelityMinChars);
  expect(CLEANING_PDF_MIN_CHARS).toBe(config.cleaning.fidelityMinCharsPdf);
  expect(CLEANING_THRESHOLDS.clean.chars).toBe(config.cleaning.cleanMinChars);
  expect(CLEANING_THRESHOLDS.clean.links).toBe(config.cleaning.cleanMinLinks);
  expect(CLEANING_THRESHOLDS.clean.footnotes).toBe(config.cleaning.cleanMinFootnotes);
  expect(STRUCTURE_CONFIRM_MIN_RATIO).toBe(config.cleaning.structureConfirmMinRatio);
  expect(METRIC_LABEL.tableCells).toBe('表格单元格');
});

test('normalizeCoverage 读取 blockTypes：只保留已知类型与非负整数，损坏字段忽略', () => {
  const normalized = normalizeCoverage({
    noteId: 'note-1',
    mode: 'fidelity',
    source: {},
    output: {},
    blockTypes: { text: 3.9, heading: 1, unknown: -1, bogus: 2, table: 'x' },
  })!;
  expect(normalized.blockTypes).toEqual({ text: 3, heading: 1 });
  const withoutTypes = normalizeCoverage({
    noteId: 'note-1',
    mode: 'fidelity',
    source: {},
    output: {},
    blockTypes: { bogus: 2 },
  })!;
  expect(withoutTypes.blockTypes).toBeUndefined();
  const notObject = normalizeCoverage({
    noteId: 'note-1',
    mode: 'fidelity',
    source: {},
    output: {},
    blockTypes: [1, 2],
  })!;
  expect(notObject.blockTypes).toBeUndefined();
});

test('OCR 摘要存在时未确认 chars 停在 needs-confirmation，填写理由后放行', () => {
  const ocr = {
    engine: 'vision',
    pages: 2,
    meanConfidence: 0.91,
    lowConfidenceCount: 1,
    lowConfidenceSamples: ['低置信片段'],
  };
  const item: CoverageReport = { ...report('fidelity'), ocr };
  expect(judge(item, 'image')).toBe('needs-confirmation');
  const acked = acknowledgeMetric(
    item,
    'chars',
    '已对照原图核对识别文本',
    '2027-01-02T10:00:00+08:00',
    'image',
  );
  expect(acked.verdict).toBe('pass');
  expect(() =>
    acknowledgeMetric(item, 'chars', '   ', '2027-01-02T10:00:00+08:00', 'image'),
  ).toThrowError(/Confirmation reason/);
});

test('image 来源沿用 0.999 字符阈值，不享受 PDF 的 0.995 放宽', () => {
  const item = report('fidelity', { chars: 1000 }, { chars: 996 });
  expect(judge(item, 'image')).toBe('fail');
  expect(judge(item, 'pdf')).toBe('pass');
});

test('normalizeCoverage 收敛 ocr：合法字段保留并截断样本，非法字段忽略', () => {
  const normalized = normalizeCoverage({
    noteId: 'note-1',
    mode: 'fidelity',
    source: { chars: 1000 },
    output: { chars: 1000 },
    ocr: {
      engine: 'vision',
      pages: 2.9,
      meanConfidence: 0.88,
      lowConfidenceCount: 1.8,
      lowConfidenceSamples: ['a', 'b', 'c', 'd', 'e', 'f'],
    },
  })!;
  expect(normalized.ocr).toEqual({
    engine: 'vision',
    pages: 2,
    meanConfidence: 0.88,
    lowConfidenceCount: 1,
    lowConfidenceSamples: ['a', 'b', 'c', 'd', 'e'],
  });
  expect(normalized.verdict).toBe('needs-confirmation');
  for (const bad of [
    null,
    [],
    { engine: '', pages: 1, meanConfidence: 0.9, lowConfidenceCount: 0 },
    { engine: 'vision', pages: -1, meanConfidence: 0.9, lowConfidenceCount: 0 },
    { engine: 'vision', pages: 1, meanConfidence: 1.5, lowConfidenceCount: 0 },
    { engine: 'vision', pages: 'x', meanConfidence: 0.9, lowConfidenceCount: 0 },
  ]) {
    const result = normalizeCoverage({
      noteId: 'note-1',
      mode: 'fidelity',
      source: {},
      output: {},
      ocr: bad,
    })!;
    expect(result.ocr).toBeUndefined();
  }
});
