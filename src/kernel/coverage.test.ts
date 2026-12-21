import { expect, test } from 'vitest';
import type { CoverageCounts, CoverageMode, CoverageReport, RemovedBlock } from './coverage';
import {
  addCounts,
  buildRatios,
  coveragePath,
  ensureReviewable,
  judgeCoverage,
  ratioOf,
  zeroCounts,
} from './coverage';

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
