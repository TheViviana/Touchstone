import { TouchstoneError } from './errors';
import { countMarkdown } from './markdown-count';
import type { CoverageCounts } from './markdown-count';
import { normalizeBrokenRefs } from './markdown-images';
import type { BrokenRef } from './markdown-images';

export type { CoverageCounts } from './markdown-count';
export type { BrokenRef } from './markdown-images';

export type CoverageMode = 'fidelity' | 'clean';
export type CoverageVerdict = 'pass' | 'fail' | 'needs-confirmation';
export type CoverageMetric =
  'chars' | 'headings' | 'links' | 'images' | 'tables' | 'tableRows' | 'tableCells' | 'footnotes';
/** 外部引擎版面块类型；`unknown` 承接上游新增但尚未映射的类型，不静默丢弃。 */
export type CoverageBlockType =
  'text' | 'heading' | 'table' | 'image' | 'formula' | 'header' | 'footer' | 'unknown';
/** 来源决定字符阈值分档：PDF 文本层有连字符与字距的固有误差。 */
export type CoverageSourceKind = 'pdf' | 'html' | 'epub' | 'markdown' | 'manual';

export interface UnmeasuredMetric {
  metric: CoverageMetric;
  /** absent：该格式没有这种结构；unreachable：可能有但测不到（如 PDF 的内嵌图片）。 */
  reason: 'absent' | 'unreachable';
}

export interface CoverageAck {
  metric: CoverageMetric;
  /** 必须写清"这次缺失为什么可接受"；空串不算确认。 */
  reason: string;
  confirmedAt: string;
}

export interface CoverageLimitation {
  metric: CoverageMetric;
  /** 导入器自知的能力缺口，例如"PDF 合并单元格未还原"；确认界面必须原样展示。 */
  detail: string;
}

/** 原件里的位置锚点：MinerU 模式用页号 + 坐标，内置模式仍用字符偏移。 */
export interface RemovedBlockAnchor {
  page: number;
  bbox: [number, number, number, number];
}

export interface RemovedBlock {
  kind: string;
  text: string;
  /** 内置模式的字符偏移；与 `page`/`bbox` 二选一，两者都没有时视为"位置未记录"。 */
  sourceOffset?: [number, number];
  page?: number;
  bbox?: [number, number, number, number];
  /** clean 模式记录删除行在清洗后正文中的插入位置，恢复时可原位插回。 */
  outputOffset?: number;
  reason: string;
  /** 用户逐块确认"这次删除合理"；未确认的删除不能放行。 */
  confirmed: boolean;
}

/** 生成该报告的解析引擎；内置解析器记 `builtin`，`version` 取解析器版本。 */
export interface CoverageEngine {
  id: 'builtin' | 'mineru';
  version: string;
  mode?: string;
}

export interface CoverageReport {
  noteId: string;
  mode: CoverageMode;
  origin: 'import' | 'manual';
  /** 产出该报告的解析引擎；旧版报告没有这项，不参与判定。 */
  engine?: CoverageEngine;
  source: CoverageCounts;
  output: CoverageCounts;
  ratios: CoverageCounts;
  /** 该来源测不到的指标；不得用 0 冒充"没有丢失"。 */
  unmeasured: UnmeasuredMetric[];
  /** 逐指标确认的缺失；缺 reason 或 confirmedAt 的不算确认。 */
  acknowledged: CoverageAck[];
  /** 导入器自知的转换能力缺口；确认时必须先看到它，避免"盲点确认"。 */
  limitations: CoverageLimitation[];
  removedBlocks: RemovedBlock[];
  /** 断图/失效引用：非空且未确认 images 时不得放行；旧报告没有这一项。 */
  brokenRefs?: BrokenRef[];
  /** 外部引擎的按块类型计数（含未知类型）；旧报告或内置解析器没有这一项。 */
  blockTypes?: Partial<Record<CoverageBlockType, number>>;
  warnings: string[];
  verdict: CoverageVerdict;
}

/** 判定所需的最小报告面：确认与未测登记都参与判定。 */
export type CoverageJudgeInput = Pick<
  CoverageReport,
  | 'output'
  | 'ratios'
  | 'removedBlocks'
  | 'brokenRefs'
  | 'unmeasured'
  | 'acknowledged'
  | 'limitations'
  | 'warnings'
>;

/** 与 `Prompt.md` 6.3.3 阈值表一一对应；改这里必须先改规格。 */
export const CLEANING_THRESHOLDS: Record<CoverageMode, CoverageCounts> = {
  fidelity: {
    chars: 0.999,
    headings: 1,
    links: 1,
    images: 1,
    tables: 1,
    tableRows: 1,
    tableCells: 1,
    footnotes: 1,
  },
  clean: {
    chars: 0.98,
    headings: 1,
    links: 0.99,
    images: 1,
    tables: 1,
    tableRows: 1,
    tableCells: 1,
    footnotes: 0.95,
  },
};

/** PDF 文本层抽取的固有误差；本轮唯一放宽的字符阈值（`Prompt.md` 6.3.3）。 */
export const CLEANING_PDF_MIN_CHARS = 0.995;
/** 结构指标低于该比例直接 fail，不允许确认（`Prompt.md` 6.3.3）。 */
export const STRUCTURE_CONFIRM_MIN_RATIO = 0.5;

/** 硬指标不因确认而放行；结构指标缺失必须由 `limitations`/`warnings` 说明能力缺口。 */
const STRUCTURE_METRICS: readonly CoverageMetric[] = [
  'links',
  'images',
  'tables',
  'tableRows',
  'tableCells',
];

export const METRIC_LABEL: Record<CoverageMetric, string> = {
  chars: '字符',
  headings: '标题',
  links: '链接',
  images: '图片',
  tables: '表格',
  tableRows: '表格行',
  tableCells: '表格单元格',
  footnotes: '脚注',
};

const NOTE_ID = /^[a-z0-9-]{1,64}$/i;

/** 覆盖报告的固定落点：`.touchstone/coverage/<note-id>.json`（`Prompt.md` 5.1）。 */
export function coveragePath(noteId: string): string {
  if (!NOTE_ID.test(noteId)) {
    throw new TouchstoneError('FILE_ESCAPE', `Invalid note id: ${noteId}`);
  }
  return `.touchstone/coverage/${noteId}.json`;
}

export function zeroCounts(): CoverageCounts {
  return {
    chars: 0,
    headings: 0,
    links: 0,
    images: 0,
    tables: 0,
    tableRows: 0,
    tableCells: 0,
    footnotes: 0,
  };
}

export function addCounts(total: CoverageCounts, part: CoverageCounts): CoverageCounts {
  return {
    chars: total.chars + part.chars,
    headings: total.headings + part.headings,
    links: total.links + part.links,
    images: total.images + part.images,
    tables: total.tables + part.tables,
    tableRows: total.tableRows + part.tableRows,
    tableCells: total.tableCells + part.tableCells,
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
    tableRows: ratioOf(source.tableRows, output.tableRows),
    tableCells: ratioOf(source.tableCells, output.tableCells),
    footnotes: ratioOf(source.footnotes, output.footnotes),
  };
}

/** 报告是否对该指标登记了能力缺口；没有缺口说明就去确认等于"盲点放行"。 */
function hasGap(input: CoverageJudgeInput, metric: CoverageMetric): boolean {
  if (input.limitations.some((item) => item.metric === metric)) return true;
  const label = METRIC_LABEL[metric];
  return input.warnings.some(
    (warning) =>
      warning.includes(label) || (metric.startsWith('table') && warning.includes('表格')),
  );
}

function acknowledged(input: CoverageJudgeInput, metric: CoverageMetric): boolean {
  return input.acknowledged.some(
    (item) => item.metric === metric && item.reason.trim() !== '' && item.confirmedAt.trim() !== '',
  );
}

/**
 * 判定顺序：硬指标（字符/标题/脚注）与结构比例 < 0.5 直接 fail；
 * 结构缺失必须有已登记的能力缺口，且逐指标确认后才抬到 pass；
 * 未确认删除块、未测 `absent`/`unreachable` 只能停在 needs-confirmation。
 */
export function judgeCoverage(
  input: CoverageJudgeInput,
  mode: CoverageMode,
  sourceKind: CoverageSourceKind = 'markdown',
): CoverageVerdict {
  const threshold = CLEANING_THRESHOLDS[mode];
  const charsMin =
    mode === 'fidelity' && sourceKind === 'pdf' ? CLEANING_PDF_MIN_CHARS : threshold.chars;
  if (input.ratios.chars < charsMin) return 'fail';
  if (input.ratios.headings < 1) return 'fail';

  // 测不到的指标按 `unmeasured` 单独判定，不能用 0 比例冒充"测得没丢"。
  const absent = new Set(
    input.unmeasured.filter((item) => item.reason === 'absent').map((item) => item.metric),
  );
  const unreachable = input.unmeasured.filter((item) => item.reason === 'unreachable');
  const unmeasurable = new Set(unreachable.map((item) => item.metric));

  if (!absent.has('footnotes') && !unmeasurable.has('footnotes')) {
    if (input.ratios.footnotes < threshold.footnotes) return 'fail';
  }

  let needsConfirmation = input.removedBlocks.some((block) => !block.confirmed);
  if ((input.brokenRefs ?? []).length > 0 && !acknowledged(input, 'images')) {
    needsConfirmation = true;
  }

  for (const metric of STRUCTURE_METRICS) {
    if (absent.has(metric) || unmeasurable.has(metric)) continue;
    const ratio = input.ratios[metric];
    if (ratio >= 1) continue;
    if (ratio < STRUCTURE_CONFIRM_MIN_RATIO) return 'fail';
    if (ratio < threshold[metric]) {
      // 低于阈值仍可确认，但前提是报告写清了哪条转换能力没覆盖。
      if (!hasGap(input, metric)) return 'fail';
      if (!acknowledged(input, metric)) needsConfirmation = true;
      continue;
    }
    // 比例已达标但未到 100%：结构目标仍是 100%，确认只做兜底。
    if (!acknowledged(input, metric)) needsConfirmation = true;
  }

  if (unreachable.length > 0 && !unreachable.some((item) => acknowledged(input, item.metric))) {
    needsConfirmation = true;
  }
  for (const item of input.unmeasured) {
    if (item.reason !== 'absent') continue;
    if (input.output[item.metric] > 0 && !acknowledged(input, item.metric)) {
      needsConfirmation = true;
    }
  }

  return needsConfirmation ? 'needs-confirmation' : 'pass';
}

function judgeOf(report: CoverageReport, sourceKind: CoverageSourceKind): CoverageVerdict {
  return judgeCoverage(report, report.mode, sourceKind);
}

/**
 * 进入审核的领域闸门：报告必须存在且判定通过。
 * 缺失与不达标给不同错误码，调用方可以据此区分"没测量"和"测了不合格"。
 */
export function ensureReviewable(report: CoverageReport | null, noteId: string): CoverageReport {
  if (!report) {
    throw new TouchstoneError(
      'STATE_INVALID',
      `Coverage report is missing; cannot review: ${noteId}`,
    );
  }
  if (report.verdict !== 'pass') {
    throw new TouchstoneError(
      'COVERAGE_FAILED',
      `Coverage report did not pass (${report.verdict}); cannot review: ${noteId}`,
    );
  }
  return report;
}

function blockAt(report: CoverageReport, index: number): RemovedBlock {
  const block = report.removedBlocks[index];
  if (!block) {
    throw new TouchstoneError(
      'STATE_INVALID',
      `Removed block index out of range: ${index} (total ${report.removedBlocks.length})`,
    );
  }
  return block;
}

function withBlocks(
  report: CoverageReport,
  blocks: RemovedBlock[],
  sourceKind: CoverageSourceKind,
): CoverageReport {
  const next: CoverageReport = { ...report, removedBlocks: blocks };
  return { ...next, verdict: judgeOf(next, sourceKind) };
}

/** 用户确认"这次删除合理"；报告不可变，返回新对象并重算判定。 */
export function confirmBlock(
  report: CoverageReport,
  index: number,
  sourceKind: CoverageSourceKind = 'markdown',
): CoverageReport {
  blockAt(report, index);
  return withBlocks(
    report,
    report.removedBlocks.map((block, position) =>
      position === index ? { ...block, confirmed: true } : block,
    ),
    sourceKind,
  );
}

/**
 * 逐块恢复：把该块从删除清单摘掉，并把块交还调用方插回正文。
 * 源偏移指向原文档，Markdown 与原文档没有字节级映射，因此正文里的位置由服务决定。
 */
export function restoreBlock(
  report: CoverageReport,
  index: number,
  sourceKind: CoverageSourceKind = 'markdown',
): { report: CoverageReport; block: RemovedBlock } {
  const block = blockAt(report, index);
  const shift = block.text.length + 1;
  const remaining = report.removedBlocks
    .filter((_, position) => position !== index)
    .map((other) =>
      block.outputOffset !== undefined &&
      other.outputOffset !== undefined &&
      other.outputOffset >= block.outputOffset
        ? { ...other, outputOffset: other.outputOffset + shift }
        : other,
    );
  return { block, report: withBlocks(report, remaining, sourceKind) };
}

/**
 * 恢复删除块：clean 模式有 `outputOffset` 时原位插回（多块依次恢复时偏移已随报告更新）；
 * 没有位置信息（旧报告/导入引擎只有原件坐标）时退回文末恢复区。
 */
export function restoreBlockToBody(body: string, block: RemovedBlock): string {
  if (block.outputOffset === undefined) return appendRestoredBlock(body, block);
  const pos = Math.min(Math.max(0, Math.trunc(block.outputOffset)), body.length);
  const before = body.slice(0, pos);
  const after = body.slice(pos);
  const prefix = before === '' || before.endsWith('\n') ? before : `${before}\n`;
  const suffix = after === '' ? '\n' : after.startsWith('\n') ? after : `\n${after}`;
  return `${prefix}${block.text}${suffix}`;
}

/** 恢复区的固定形态：来源标记 + 原样文本，便于在正文里回溯到原件位置。 */
export function appendRestoredBlock(body: string, block: RemovedBlock): string {
  const head = body.replace(/\s+$/, '');
  return `${head}\n\n<!-- restored: ${block.kind} ${anchorText(block)} -->\n${block.text}\n`;
}

/** 标记里的位置文本：页号 + 坐标优先，没有坐标时退回字符偏移，两者都缺省不假装有位置。 */
function anchorText(block: RemovedBlock): string {
  if (block.page !== undefined) {
    const bbox = block.bbox ? block.bbox.join(',') : '坐标未记录';
    return `page ${block.page} bbox ${bbox}`;
  }
  if (block.sourceOffset) return `${block.sourceOffset[0]}-${block.sourceOffset[1]}`;
  return '位置未记录';
}

/**
 * 逐指标确认缺失：理由为空直接拒绝（不允许"点一下放行"）。
 * 同一指标重复确认时覆盖旧理由，`confirmedAt` 记录确认时刻。
 */
export function acknowledgeMetric(
  report: CoverageReport,
  metric: CoverageMetric,
  reason: string,
  confirmedAt: string,
  sourceKind: CoverageSourceKind = 'markdown',
): CoverageReport {
  const trimmed = reason.trim();
  if (trimmed === '') {
    throw new TouchstoneError('STATE_INVALID', `Confirmation reason is required: ${metric}`);
  }
  if (confirmedAt.trim() === '') {
    throw new TouchstoneError('STATE_INVALID', `Confirmation time is required: ${metric}`);
  }
  const next: CoverageReport = {
    ...report,
    acknowledged: [
      ...report.acknowledged.filter((item) => item.metric !== metric),
      { metric, reason: trimmed, confirmedAt },
    ],
  };
  return { ...next, verdict: judgeOf(next, sourceKind) };
}

/** 正文变了就重算输出计数与比例；删除清单、来源计数与已确认项不动。 */
export function remeasure(
  report: CoverageReport,
  markdown: string,
  sourceKind: CoverageSourceKind = 'markdown',
): CoverageReport {
  const output = countMarkdown(markdown);
  const next: CoverageReport = {
    ...report,
    output,
    ratios: buildRatios(report.source, output),
  };
  return { ...next, verdict: judgeOf(next, sourceKind) };
}

const METRICS: readonly CoverageMetric[] = [
  'chars',
  'headings',
  'links',
  'images',
  'tables',
  'tableRows',
  'tableCells',
  'footnotes',
];

function isMetric(value: unknown): value is CoverageMetric {
  return typeof value === 'string' && (METRICS as readonly string[]).includes(value);
}

/** 旧版报告缺字段时按 0 补齐；缺的计数不能凭空变成"没丢"。 */
function normalizeCounts(value: unknown): CoverageCounts {
  const counts = zeroCounts();
  if (typeof value !== 'object' || value === null) return counts;
  for (const metric of METRICS) {
    const raw = (value as Record<string, unknown>)[metric];
    if (typeof raw === 'number' && Number.isFinite(raw)) counts[metric] = raw;
  }
  return counts;
}

function normalizeEngine(value: unknown): CoverageEngine | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const engine = value as Partial<CoverageEngine>;
  if (engine.id !== 'builtin' && engine.id !== 'mineru') return undefined;
  if (typeof engine.version !== 'string' || engine.version === '') return undefined;
  return typeof engine.mode === 'string' && engine.mode !== ''
    ? { id: engine.id, version: engine.version, mode: engine.mode }
    : { id: engine.id, version: engine.version };
}

function isBbox(value: unknown): value is [number, number, number, number] {
  return Array.isArray(value) && value.length === 4 && value.every((item) => Number.isFinite(item));
}

/** 删除块的可识别性：字符偏移或页号 + 坐标至少要有一组，否则在界面上无法定位。 */
function normalizeBlock(block: RemovedBlock): RemovedBlock | null {
  if (typeof block?.kind !== 'string' || typeof block?.text !== 'string') return null;
  if (typeof block?.reason !== 'string') return null;
  const hasOffset = Array.isArray(block.sourceOffset) && block.sourceOffset.length === 2;
  const hasAnchor = typeof block.page === 'number' && isBbox(block.bbox);
  if (!hasOffset && !hasAnchor) return null;
  const outputOffset =
    typeof block.outputOffset === 'number' && Number.isFinite(block.outputOffset)
      ? { outputOffset: Math.max(0, Math.trunc(block.outputOffset)) }
      : {};
  return {
    kind: block.kind,
    text: block.text,
    ...(hasOffset ? { sourceOffset: block.sourceOffset } : {}),
    ...(hasAnchor ? { page: block.page, bbox: block.bbox } : {}),
    ...outputOffset,
    reason: block.reason,
    confirmed: block.confirmed === true,
  };
}

/**
 * 读回磁盘上的覆盖报告：CL-045 之前的报告没有 `unmeasured`/`acknowledged`/`limitations`
 * 与表格两项，直接渲染会让界面在白屏上崩掉。这里按字段补齐并从 source/output 重算比例与判定，
 * 旧数据因此仍可打开、仍按当前口径判定（不静默抬成 pass）。
 */
const BLOCK_TYPE_KEYS: readonly CoverageBlockType[] = [
  'text',
  'heading',
  'table',
  'image',
  'formula',
  'header',
  'footer',
  'unknown',
];

function normalizeBlockTypes(value: unknown): Partial<Record<CoverageBlockType, number>> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const output: Partial<Record<CoverageBlockType, number>> = {};
  for (const key of BLOCK_TYPE_KEYS) {
    const raw = (value as Record<string, unknown>)[key];
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
      output[key] = Math.floor(raw);
    }
  }
  return Object.keys(output).length > 0 ? output : null;
}

export function normalizeCoverage(
  raw: unknown,
  sourceKind: CoverageSourceKind = 'markdown',
): CoverageReport | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const value = raw as Partial<CoverageReport>;
  if (typeof value.noteId !== 'string' || value.noteId === '') return null;
  if (value.mode !== 'fidelity' && value.mode !== 'clean') return null;

  const source = normalizeCounts(value.source);
  const output = normalizeCounts(value.output);
  const unmeasured = Array.isArray(value.unmeasured)
    ? value.unmeasured.filter(
        (item): item is UnmeasuredMetric =>
          isMetric(item?.metric) && (item?.reason === 'absent' || item?.reason === 'unreachable'),
      )
    : [];
  const acknowledged = Array.isArray(value.acknowledged)
    ? value.acknowledged.filter(
        (item): item is CoverageAck =>
          isMetric(item?.metric) &&
          typeof item?.reason === 'string' &&
          typeof item?.confirmedAt === 'string',
      )
    : [];
  const limitations = Array.isArray(value.limitations)
    ? value.limitations.filter(
        (item): item is CoverageLimitation =>
          isMetric(item?.metric) && typeof item?.detail === 'string',
      )
    : [];
  const removedBlocks = Array.isArray(value.removedBlocks)
    ? value.removedBlocks
        .filter((block): block is RemovedBlock => typeof block === 'object' && block !== null)
        .map((block) => normalizeBlock(block))
        .filter((block): block is RemovedBlock => block !== null)
    : [];
  const warnings = Array.isArray(value.warnings)
    ? value.warnings.filter((warning): warning is string => typeof warning === 'string')
    : [];
  const engine = normalizeEngine(value.engine);
  const blockTypes = normalizeBlockTypes(value.blockTypes);
  const brokenRefs = normalizeBrokenRefs(value.brokenRefs);

  const report: CoverageReport = {
    noteId: value.noteId,
    mode: value.mode,
    origin: value.origin === 'manual' ? 'manual' : 'import',
    ...(engine ? { engine } : {}),
    ...(blockTypes ? { blockTypes } : {}),
    source,
    output,
    ratios: buildRatios(source, output),
    unmeasured,
    acknowledged,
    limitations,
    removedBlocks,
    ...(brokenRefs.length > 0 ? { brokenRefs } : {}),
    warnings,
    verdict: 'pass',
  };
  return { ...report, verdict: judgeOf(report, sourceKind) };
}
