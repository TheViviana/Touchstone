import { TouchstoneError } from './errors';

export type CoverageMode = 'fidelity' | 'clean';
export type CoverageVerdict = 'pass' | 'fail' | 'needs-confirmation';
export type CoverageMetric = 'chars' | 'headings' | 'links' | 'images' | 'tables' | 'footnotes';

export interface CoverageCounts {
  chars: number;
  headings: number;
  links: number;
  images: number;
  tables: number;
  footnotes: number;
}

export interface RemovedBlock {
  kind: string;
  text: string;
  sourceOffset: [number, number];
  reason: string;
  /** 用户逐块确认"这次删除合理"；未确认的删除不能放行。 */
  confirmed: boolean;
}

export interface CoverageReport {
  noteId: string;
  mode: CoverageMode;
  origin: 'import' | 'manual';
  source: CoverageCounts;
  output: CoverageCounts;
  ratios: CoverageCounts;
  removedBlocks: RemovedBlock[];
  warnings: string[];
  verdict: CoverageVerdict;
}

/** 与 `Prompt.md` 6.3 阈值表一一对应；改这里必须先改规格。 */
export const CLEANING_THRESHOLDS: Record<CoverageMode, CoverageCounts> = {
  fidelity: { chars: 0.999, headings: 1, links: 1, images: 1, tables: 1, footnotes: 1 },
  clean: { chars: 0.98, headings: 1, links: 0.99, images: 1, tables: 1, footnotes: 0.95 },
};

const HARD_METRICS: readonly CoverageMetric[] = ['chars', 'headings', 'links', 'images'];
const CONFIRMABLE_METRICS: readonly CoverageMetric[] = ['tables', 'footnotes'];

const NOTE_ID = /^[a-z0-9-]{1,64}$/i;

/** 覆盖报告的固定落点：`.touchstone/coverage/<note-id>.json`（`Prompt.md` 5.1）。 */
export function coveragePath(noteId: string): string {
  if (!NOTE_ID.test(noteId)) {
    throw new TouchstoneError('FILE_ESCAPE', `笔记 id 非法：${noteId}`);
  }
  return `.touchstone/coverage/${noteId}.json`;
}

export function zeroCounts(): CoverageCounts {
  return { chars: 0, headings: 0, links: 0, images: 0, tables: 0, footnotes: 0 };
}

export function addCounts(total: CoverageCounts, part: CoverageCounts): CoverageCounts {
  return {
    chars: total.chars + part.chars,
    headings: total.headings + part.headings,
    links: total.links + part.links,
    images: total.images + part.images,
    tables: total.tables + part.tables,
    footnotes: total.footnotes + part.footnotes,
  };
}

export function ratioOf(source: number, output: number): number {
  if (source === 0) return output === 0 ? 1 : 0;
  return output / source;
}

export function buildRatios(source: CoverageCounts, output: CoverageCounts): CoverageCounts {
  return {
    chars: ratioOf(source.chars, output.chars),
    headings: ratioOf(source.headings, output.headings),
    links: ratioOf(source.links, output.links),
    images: ratioOf(source.images, output.images),
    tables: ratioOf(source.tables, output.tables),
    footnotes: ratioOf(source.footnotes, output.footnotes),
  };
}

/**
 * 硬指标（字符/标题/链接/图片）不达标直接 fail，不允许手动放行。
 * `clean` 模式下表格与脚注可逐项确认；脚注低于 0.95 视为解析缺陷，也不可确认放行。
 */
export function judgeCoverage(
  report: Pick<CoverageReport, 'ratios' | 'removedBlocks'>,
  mode: CoverageMode,
): CoverageVerdict {
  const threshold = CLEANING_THRESHOLDS[mode];
  if (HARD_METRICS.some((metric) => report.ratios[metric] < threshold[metric])) return 'fail';
  if (mode === 'fidelity') {
    return CONFIRMABLE_METRICS.some((metric) => report.ratios[metric] < threshold[metric])
      ? 'fail'
      : 'pass';
  }
  if (report.ratios.footnotes < threshold.footnotes) return 'fail';
  const lossy = CONFIRMABLE_METRICS.some((metric) => report.ratios[metric] < 1);
  if (lossy && report.removedBlocks.length === 0) return 'fail';
  if (report.removedBlocks.some((block) => !block.confirmed)) return 'needs-confirmation';
  return 'pass';
}

/**
 * 进入审核的领域闸门：报告必须存在且判定通过。
 * 缺失与不达标给不同错误码，调用方可以据此区分"没测量"和"测了不合格"。
 */
export function ensureReviewable(report: CoverageReport | null, noteId: string): CoverageReport {
  if (!report) {
    throw new TouchstoneError('STATE_INVALID', `缺少覆盖报告，不能进入审核：${noteId}`);
  }
  if (report.verdict !== 'pass') {
    throw new TouchstoneError(
      'COVERAGE_FAILED',
      `覆盖报告未通过（${report.verdict}），不能进入审核：${noteId}`,
    );
  }
  return report;
}
