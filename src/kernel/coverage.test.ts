import { expect, test } from 'vitest';
import type { CoverageCounts, CoverageMode, CoverageReport, RemovedBlock } from './coverage';
import {
  addCounts,
  appendRestoredBlock,
  buildRatios,
  confirmBlock,
  coveragePath,
  ensureReviewable,
  judgeCoverage,
  ratioOf,
  remeasure,
  restoreBlock,
  zeroCounts,
} from './coverage';
import { countMarkdown } from './markdown-count';

const BASE: CoverageCounts = {
  chars: 1000,
  headings: 10,
  links: 20,
  images: 4,
  tables: 2,
  footnotes: 20,
};

function report(
  mode: CoverageMode,
  source: Partial<CoverageCounts> = {},
  output: Partial<CoverageCounts> = {},
  removedBlocks: RemovedBlock[] = [],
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
    removedBlocks,
    warnings: [],
    verdict: 'pass',
  };
}

function block(kind: string, confirmed: boolean): RemovedBlock {
  return { kind, text: '第 3 章 · 备份', sourceOffset: [10, 25], reason: '重复页眉', confirmed };
}

test('fidelity 模式字符保留低于 0.999 必须 fail', () => {
  expect(judgeCoverage(report('fidelity', {}, { chars: 998 }), 'fidelity')).toBe('fail');
  expect(judgeCoverage(report('fidelity', {}, { chars: 999 }), 'fidelity')).toBe('pass');
});

test('fidelity 模式表格或脚注有丢失即 fail，不能靠确认放行', () => {
  expect(judgeCoverage(report('fidelity', {}, { tables: 1 }), 'fidelity')).toBe('fail');
  expect(judgeCoverage(report('fidelity', {}, { footnotes: 19 }), 'fidelity')).toBe('fail');
});

test('clean 模式脚注保留低于 0.95 时不得通过', () => {
  expect(judgeCoverage(report('clean', {}, { footnotes: 18 }), 'clean')).toBe('fail');
});

test('clean 模式字符低于 0.98、链接低于 0.99、标题或图片有丢失均 fail', () => {
  expect(judgeCoverage(report('clean', {}, { chars: 979 }), 'clean')).toBe('fail');
  expect(judgeCoverage(report('clean', {}, { links: 19 }), 'clean')).toBe('fail');
  expect(judgeCoverage(report('clean', {}, { headings: 9 }), 'clean')).toBe('fail');
  expect(judgeCoverage(report('clean', {}, { images: 3 }), 'clean')).toBe('fail');
});

test('clean 模式阈值内但有未确认删除时为 needs-confirmation', () => {
  const pending = report('clean', {}, { footnotes: 19 }, [block('footnote', false)]);
  expect(judgeCoverage(pending, 'clean')).toBe('needs-confirmation');
});

test('clean 模式删除块全部确认且指标在阈值内时通过', () => {
  const confirmed = report('clean', {}, { footnotes: 19, chars: 995 }, [block('footnote', true)]);
  expect(judgeCoverage(confirmed, 'clean')).toBe('pass');
});

test('clean 模式表格丢失但没有任何记录时判 fail', () => {
  expect(judgeCoverage(report('clean', {}, { tables: 1 }), 'clean')).toBe('fail');
});

test('手写笔记的保真基线（各项比例 1）通过', () => {
  const baseline: CoverageReport = { ...report('fidelity'), origin: 'manual' };
  expect(judgeCoverage(baseline, 'fidelity')).toBe('pass');
});

test('ratioOf 在源为 0 时不给无穷大', () => {
  expect(ratioOf(0, 0)).toBe(1);
  expect(ratioOf(0, 3)).toBe(0);
  expect(ratioOf(1000, 999)).toBe(0.999);
});

test('覆盖报告落在 .touchstone/coverage，非法 note-id 直接拒绝', () => {
  expect(coveragePath('note-01J8Z3')).toBe('.touchstone/coverage/note-01J8Z3.json');
  expect(() => coveragePath('../etc/passwd')).toThrowError(/id 非法/);
  expect(() => coveragePath('')).toThrowError(/id 非法/);
});

test('计数字段按章节累加，零值不污染汇总', () => {
  const empty = zeroCounts();
  const part: CoverageCounts = {
    chars: 3,
    headings: 1,
    links: 0,
    images: 2,
    tables: 0,
    footnotes: 0,
  };

  expect(empty).toEqual({ chars: 0, headings: 0, links: 0, images: 0, tables: 0, footnotes: 0 });
  expect(addCounts(empty, part)).toEqual(part);
  expect(addCounts(part, part)).toMatchObject({ chars: 6, headings: 2, images: 4 });
});

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
}

test('进入审核闸门：缺报告是 STATE_INVALID，不达标是 COVERAGE_FAILED，通过则原样返回', () => {
  const passing = report('fidelity');

  expect(codeOf(() => ensureReviewable(null, 'note-1'))).toBe('STATE_INVALID');
  expect(codeOf(() => ensureReviewable({ ...passing, verdict: 'fail' }, 'note-1'))).toBe(
    'COVERAGE_FAILED',
  );
  expect(
    codeOf(() => ensureReviewable({ ...passing, verdict: 'needs-confirmation' }, 'note-1')),
  ).toBe('COVERAGE_FAILED');
  expect(ensureReviewable(passing, 'note-1')).toBe(passing);
});

test('逐块确认后重算判定：还有未确认块时仍是 needs-confirmation', () => {
  const pending = report('clean', {}, { footnotes: 19 }, [
    block('footnote', false),
    block('table', false),
  ]);

  const oneDone = confirmBlock(pending, 0);
  expect(oneDone.removedBlocks[0]?.confirmed).toBe(true);
  expect(oneDone.verdict).toBe('needs-confirmation');

  expect(confirmBlock(oneDone, 1).verdict).toBe('pass');
});

test('确认不修改原报告，索引越界报 STATE_INVALID', () => {
  const pending = report('clean', {}, { footnotes: 19 }, [block('footnote', false)]);

  const done = confirmBlock(pending, 0);

  expect(pending.removedBlocks[0]?.confirmed).toBe(false);
  expect(done).not.toBe(pending);
  expect(codeOf(() => confirmBlock(pending, 3))).toBe('STATE_INVALID');
});

test('逐块恢复把块从报告里摘掉并交还片段，越界报 STATE_INVALID', () => {
  const pending = report('clean', {}, { footnotes: 19 }, [
    block('footnote', false),
    block('table', true),
  ]);

  const restored = restoreBlock(pending, 0);

  expect(restored.block.kind).toBe('footnote');
  expect(restored.report.removedBlocks.map((item) => item.kind)).toEqual(['table']);
  expect(pending.removedBlocks).toHaveLength(2);
  expect(codeOf(() => restoreBlock(pending, 9))).toBe('STATE_INVALID');
});

test('恢复块追加到正文末尾并带来源偏移标记', () => {
  const body = '# 标题\n\n正文\n';

  const out = appendRestoredBlock(body, block('footnote', false));

  expect(out.startsWith('# 标题\n\n正文')).toBe(true);
  expect(out).toContain('<!-- restored: footnote 10-25 -->');
  expect(out).toContain('第 3 章 · 备份');
  expect(out.endsWith('\n')).toBe(true);
});

test('恢复正文后按新正文重算输出计数与比例', () => {
  const pending = report('clean', {}, { footnotes: 19, chars: 995 }, [block('footnote', false)]);
  const body = appendRestoredBlock('# 标题\n\n正文', pending.removedBlocks[0]!);

  const remeasured = remeasure(pending, body);

  expect(remeasured.output).toEqual(countMarkdown(body));
  expect(remeasured.ratios.chars).toBe(ratioOf(pending.source.chars, countMarkdown(body).chars));
  expect(remeasured.removedBlocks).toEqual(pending.removedBlocks);
});
