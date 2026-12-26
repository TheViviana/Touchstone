import { useState } from 'react';
import type { CoverageMetric, CoverageReport, RemovedBlock } from '@kernel';
import {
  BLOCK_TYPE_LABEL,
  BLOCK_TYPE_ORDER,
  CLEANING_THRESHOLDS,
  STRUCTURE_CONFIRM_MIN_RATIO,
} from '@kernel';

export interface CoverageReportProps {
  report: CoverageReport;
  busy?: boolean;
  onConfirmBlock?(index: number): void;
  onRestoreBlock?(index: number): void;
  /** 逐指标确认缺失；理由为空时按钮禁用，不允许"点一下放行"。 */
  onAcknowledge?(metric: CoverageMetric, reason: string): void;
  /** 手写笔记的保真基线勾选：状态上提到面板，与「进入审核」按钮同行。 */
  baselineConfirmed?: boolean;
  onBaselineToggle?(next: boolean): void;
}

/** 进入审核的阻断原因；面板与报告共用同一套判定，避免两处口径漂移。 */
export function enterReviewBlocked(
  report: CoverageReport,
  options: { baselineConfirmed?: boolean; blockedHint?: string } = {},
): string {
  const threshold = CLEANING_THRESHOLDS[report.mode] ?? CLEANING_THRESHOLDS.fidelity;
  const gaps = report.limitations ?? [];
  const removedBlocks = report.removedBlocks ?? [];
  const acknowledged = new Set((report.acknowledged ?? []).map((item) => item.metric));
  const gapMetrics = new Set(gaps.map((item) => item.metric));
  const hasGap = (metric: CoverageMetric) =>
    gapMetrics.has(metric) ||
    (report.warnings ?? []).some((warning) => warning.includes(METRIC_LABEL[metric]));
  const unmeasuredPending = (report.unmeasured ?? []).filter((item) => {
    if (acknowledged.has(item.metric)) return false;
    return item.reason === 'unreachable' || report.output[item.metric] > 0;
  });
  const pendingMetrics = METRICS.filter((metric) => {
    if (acknowledged.has(metric)) return false;
    if (unmeasuredPending.some((item) => item.metric === metric)) return true;
    if (!STRUCTURE_METRICS.includes(metric)) return false;
    const ratio = report.ratios[metric];
    return ratio >= STRUCTURE_CONFIRM_MIN_RATIO && ratio < 1 && hasGap(metric);
  });
  const failures = METRICS.filter((metric) => (report.ratios[metric] ?? 0) < threshold[metric]);
  const reasons: string[] = [];
  if (report.verdict === 'fail') {
    const detail = failures.length
      ? `失败项：${failures.map((metric) => METRIC_LABEL[metric]).join('、')}`
      : '报告未给出失败项';
    reasons.push(`覆盖报告未通过（${detail}），不能进入审核`);
  }
  if (report.verdict === 'needs-confirmation') {
    const unconfirmed = removedBlocks.filter((block) => !block.confirmed).length;
    if (unconfirmed > 0) reasons.push(`还有 ${unconfirmed} 个删除块未确认，不能进入审核`);
    if (pendingMetrics.length > 0) {
      reasons.push(`还有 ${pendingMetrics.length} 个覆盖指标未确认，不能进入审核`);
    }
    if (unconfirmed === 0 && pendingMetrics.length === 0) {
      reasons.push('报告待确认，不能进入审核');
    }
  }
  if (report.origin === 'manual' && !options.baselineConfirmed) {
    reasons.push('手写笔记需先勾选"我已核对保真基线"，才能进入审核');
  }
  if (options.blockedHint) reasons.push(options.blockedHint);
  return reasons.join('；');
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

const METRIC_LABEL: Record<CoverageMetric, string> = {
  chars: '字符',
  headings: '标题',
  links: '链接',
  images: '图片',
  tables: '表格',
  tableRows: '表格行',
  tableCells: '表格单元格',
  footnotes: '脚注',
};

const VERDICT_LABEL: Record<CoverageReport['verdict'], string> = {
  pass: '通过',
  fail: '不通过',
  'needs-confirmation': '待确认',
};

const STRUCTURE_METRICS: readonly CoverageMetric[] = [
  'links',
  'images',
  'tables',
  'tableRows',
  'tableCells',
];

const UNMEASURED_LABEL: Record<'absent' | 'unreachable', string> = {
  absent: '该格式没有这种结构',
  unreachable: '可能有但测不到',
};

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

const ENGINE_LABEL: Record<'builtin' | 'mineru', string> = {
  builtin: '内置解析',
  mineru: 'MinerU',
};

/** 引擎必须可追溯：同一份报告的源计数口径由它决定，版本与档位一起显示。 */
function engineLabel(engine: CoverageReport['engine']): string {
  if (!engine) return '引擎未记录';
  return `${ENGINE_LABEL[engine.id]} ${engine.version}${engine.mode ? ` · ${engine.mode}` : ''}`;
}

/** 删除块的位置：内置模式是字符偏移，MinerU 模式是页号 + 坐标。 */
function blockPosition(block: RemovedBlock): string {
  if (block.sourceOffset) return `源偏移 ${block.sourceOffset[0]}-${block.sourceOffset[1]}`;
  if (block.page !== undefined) {
    return `第 ${block.page} 页${block.bbox ? ` · 坐标 ${block.bbox.join(',')}` : ''}`;
  }
  return '位置未记录';
}

/**
 * 覆盖报告是"进入审核"的唯一依据：比例表、失败项、删除块与警告都照报告原样展示，
 * 判定不达标（或手写笔记未核对保真基线）时按钮禁用，并写明原因。
 */
export function CoverageReportView({
  report,
  busy = false,
  onConfirmBlock,
  onRestoreBlock,
  onAcknowledge,
  baselineConfirmed = false,
  onBaselineToggle,
}: CoverageReportProps) {
  const [ackReasons, setAckReasons] = useState<Partial<Record<CoverageMetric, string>>>({});
  const threshold = CLEANING_THRESHOLDS[report.mode] ?? CLEANING_THRESHOLDS.fidelity;
  const removedBlocks = report.removedBlocks ?? [];
  const unmeasured = report.unmeasured ?? [];
  const ackList = report.acknowledged ?? [];
  const gaps = report.limitations ?? [];
  const warnings = report.warnings ?? [];
  const failures = METRICS.filter((metric) => (report.ratios[metric] ?? 0) < threshold[metric]);

  const acknowledged = new Set(ackList.map((item) => item.metric));
  const gapMetrics = new Set(gaps.map((item) => item.metric));
  const hasGap = (metric: CoverageMetric) =>
    gapMetrics.has(metric) || warnings.some((warning) => warning.includes(METRIC_LABEL[metric]));
  const unmeasuredPending = unmeasured.filter((item) => {
    if (acknowledged.has(item.metric)) return false;
    return item.reason === 'unreachable' || report.output[item.metric] > 0;
  });
  const pendingMetrics = METRICS.filter((metric) => {
    if (acknowledged.has(metric)) return false;
    if (unmeasuredPending.some((item) => item.metric === metric)) return true;
    if (!STRUCTURE_METRICS.includes(metric)) return false;
    const ratio = report.ratios[metric];
    // 低于 0.5 或报告没写能力缺口时不可确认；确认只覆盖"转换器已尽力"的缺口。
    return ratio >= STRUCTURE_CONFIRM_MIN_RATIO && ratio < 1 && hasGap(metric);
  });

  return (
    <section className="coverage-report" aria-label="覆盖报告">
      <p className="coverage-report__meta">
        <span
          className={`coverage-report__verdict coverage-report__verdict--${report.verdict}`}
          data-testid="coverage-verdict"
        >
          {VERDICT_LABEL[report.verdict]}
        </span>
        <span data-testid="coverage-origin">{report.origin === 'manual' ? '手写' : '导入'}</span>
        <span>{report.mode === 'fidelity' ? '保真模式' : '清洗模式'}</span>
        <span data-testid="coverage-engine">{engineLabel(report.engine)}</span>
      </p>
      <ul className="coverage-ratios" aria-label="覆盖比例">
        {METRICS.map((metric) => (
          <li
            key={metric}
            className={
              report.ratios[metric] < threshold[metric]
                ? 'coverage-ratios__item coverage-ratios__item--fail'
                : 'coverage-ratios__item'
            }
          >
            <span className="coverage-ratios__label">{METRIC_LABEL[metric]}</span>
            <span data-testid={`coverage-${metric}`}>{percent(report.ratios[metric])}</span>
            <span className="coverage-ratios__threshold">阈值 {percent(threshold[metric])}</span>
          </li>
        ))}
      </ul>
      {failures.length > 0 && (
        <ul className="coverage-failures" data-testid="coverage-failures" aria-label="未达阈值项">
          {failures.map((metric) => (
            <li key={metric}>
              {METRIC_LABEL[metric]} {percent(report.ratios[metric])} &lt;{' '}
              {percent(threshold[metric])}
            </li>
          ))}
        </ul>
      )}
      {report.blockTypes && Object.keys(report.blockTypes).length > 0 && (
        <div className="coverage-block-types" data-testid="coverage-block-types">
          <h4 className="coverage-block-types__title">按块类型计数</h4>
          <ul className="coverage-block-types__list" aria-label="按块类型计数">
            {BLOCK_TYPE_ORDER.filter((type) => (report.blockTypes?.[type] ?? 0) > 0).map((type) => (
              <li key={type} data-testid={`coverage-block-type-${type}`}>
                {BLOCK_TYPE_LABEL[type]}：{report.blockTypes?.[type] ?? 0} 块
              </li>
            ))}
          </ul>
        </div>
      )}
      {unmeasured.length > 0 && (
        <ul className="coverage-unmeasured" data-testid="coverage-unmeasured" aria-label="未测指标">
          {unmeasured.map((item) => (
            <li key={`${item.metric}-${item.reason}`}>
              {METRIC_LABEL[item.metric]}：{UNMEASURED_LABEL[item.reason]}
            </li>
          ))}
        </ul>
      )}
      {gaps.length > 0 && (
        <ul
          className="coverage-limitations"
          data-testid="coverage-limitations"
          aria-label="转换能力缺口"
        >
          {gaps.map((item) => (
            <li key={`${item.metric}-${item.detail}`}>
              {METRIC_LABEL[item.metric]}：{item.detail}
            </li>
          ))}
        </ul>
      )}
      {pendingMetrics.length > 0 && (
        <div className="coverage-ack" data-testid="coverage-ack">
          <h4 className="coverage-ack__title">待确认指标 {pendingMetrics.length} 项</h4>
          <p className="coverage-ack__hint">确认前必须先看上面的能力缺口；理由为空不能确认。</p>
          <ul className="coverage-ack__list">
            {pendingMetrics.map((metric) => (
              <li key={metric} className="coverage-ack__row" data-testid={`coverage-ack-${metric}`}>
                <span className="coverage-ack__metric">
                  {METRIC_LABEL[metric]} {percent(report.ratios[metric])}
                </span>
                <input
                  className="input coverage-ack__reason"
                  aria-label={`确认理由-${METRIC_LABEL[metric]}`}
                  placeholder="写清这次缺失为什么可接受"
                  value={ackReasons[metric] ?? ''}
                  disabled={busy || !onAcknowledge}
                  onChange={(event) =>
                    setAckReasons((current) => ({ ...current, [metric]: event.target.value }))
                  }
                />
                <button
                  className="button"
                  disabled={busy || !onAcknowledge || (ackReasons[metric] ?? '').trim() === ''}
                  onClick={() => onAcknowledge?.(metric, ackReasons[metric] ?? '')}
                >
                  确认该指标
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {removedBlocks.length > 0 && (
        <div className="coverage-blocks">
          <h4 className="coverage-blocks__title">删除块 {removedBlocks.length} 处</h4>
          <ul className="coverage-blocks__list">
            {removedBlocks.map((block, index) => (
              <li
                key={`${block.kind}-${block.page ?? 'p'}-${block.sourceOffset?.[0] ?? 'o'}`}
                className="coverage-block"
                data-testid="removed-block"
              >
                <p className="coverage-block__text">{block.text}</p>
                <p className="coverage-block__meta">
                  {block.kind} · {block.reason} · {blockPosition(block)}
                  {block.confirmed ? ' · 已确认' : ''}
                </p>
                {(onConfirmBlock || onRestoreBlock) && (
                  <div className="coverage-block__actions">
                    {onConfirmBlock && (
                      <button
                        className="button"
                        disabled={busy || block.confirmed}
                        onClick={() => onConfirmBlock(index)}
                      >
                        确认
                      </button>
                    )}
                    {onRestoreBlock && (
                      <button
                        className="button"
                        disabled={busy}
                        onClick={() => onRestoreBlock(index)}
                      >
                        恢复
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <ul className="coverage-warnings" data-testid="coverage-warnings" aria-label="导入警告">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
      {report.origin === 'manual' && (
        <label className="coverage-baseline">
          <input
            type="checkbox"
            checked={baselineConfirmed}
            onChange={(event) => onBaselineToggle?.(event.target.checked)}
          />
          我已核对保真基线
        </label>
      )}
    </section>
  );
}
