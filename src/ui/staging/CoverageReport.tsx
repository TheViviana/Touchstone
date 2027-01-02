import { useState } from 'react';
import type {
  CoverageBlockType,
  CoverageMetric,
  CoverageReport,
  MessageKey,
  RemovedBlock,
} from '@kernel';
import {
  BLOCK_TYPE_ORDER,
  CLEANING_THRESHOLDS,
  DEFAULT_LOCALE,
  METRIC_LABEL,
  STRUCTURE_CONFIRM_MIN_RATIO,
  translate,
} from '@kernel';
import type { Locale } from '@kernel';
import { useT } from '../i18n/locale-context';

type Translate = (key: MessageKey, params?: Readonly<Record<string, string | number>>) => string;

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

const METRIC_KEYS: Record<CoverageMetric, MessageKey> = {
  chars: 'staging.coverage.metric.chars',
  headings: 'staging.coverage.metric.headings',
  links: 'staging.coverage.metric.links',
  images: 'staging.coverage.metric.images',
  tables: 'staging.coverage.metric.tables',
  tableRows: 'staging.coverage.metric.tableRows',
  tableCells: 'staging.coverage.metric.tableCells',
  footnotes: 'staging.coverage.metric.footnotes',
};

const BLOCK_TYPE_KEYS: Record<CoverageBlockType, MessageKey> = {
  text: 'staging.coverage.blockType.text',
  heading: 'staging.coverage.blockType.heading',
  table: 'staging.coverage.blockType.table',
  image: 'staging.coverage.blockType.image',
  formula: 'staging.coverage.blockType.formula',
  header: 'staging.coverage.blockType.header',
  footer: 'staging.coverage.blockType.footer',
  unknown: 'staging.coverage.blockType.unknown',
};

const VERDICT_KEYS: Record<CoverageReport['verdict'], MessageKey> = {
  pass: 'staging.coverage.verdict.pass',
  fail: 'staging.coverage.verdict.fail',
  'needs-confirmation': 'staging.coverage.verdict.needsConfirmation',
};

const UNMEASURED_KEYS: Record<'absent' | 'unreachable', MessageKey> = {
  absent: 'staging.coverage.unmeasured.absent',
  unreachable: 'staging.coverage.unmeasured.unreachable',
};

/** 进入审核的阻断原因；面板与报告共用同一套判定，避免两处口径漂移。 */
export function enterReviewBlocked(
  report: CoverageReport,
  options: { baselineConfirmed?: boolean; blockedHint?: string; locale?: Locale } = {},
): string {
  const locale = options.locale ?? DEFAULT_LOCALE;
  const metricLabel = (metric: CoverageMetric): string => translate(locale, METRIC_KEYS[metric]);
  const threshold = CLEANING_THRESHOLDS[report.mode] ?? CLEANING_THRESHOLDS.fidelity;
  const gaps = report.limitations ?? [];
  const removedBlocks = report.removedBlocks ?? [];
  const brokenRefs = report.brokenRefs ?? [];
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
    if (metric === 'images' && brokenRefs.length > 0) return true;
    if (!STRUCTURE_METRICS.includes(metric)) return false;
    const ratio = report.ratios[metric];
    return ratio >= STRUCTURE_CONFIRM_MIN_RATIO && ratio < 1 && hasGap(metric);
  });
  const failures = METRICS.filter((metric) => (report.ratios[metric] ?? 0) < threshold[metric]);
  const reasons: string[] = [];
  if (report.verdict === 'fail') {
    const detail = failures.length
      ? translate(locale, 'staging.coverage.blocked.failDetail', {
          items: failures
            .map(metricLabel)
            .join(translate(locale, 'staging.coverage.listSeparator')),
        })
      : translate(locale, 'staging.coverage.blocked.noFailDetail');
    reasons.push(translate(locale, 'staging.coverage.blocked.fail', { detail }));
  }
  if (report.verdict === 'needs-confirmation') {
    const unconfirmed = removedBlocks.filter((block) => !block.confirmed).length;
    if (unconfirmed > 0) {
      reasons.push(
        translate(locale, 'staging.coverage.blocked.unconfirmedBlocks', { count: unconfirmed }),
      );
    }
    if (brokenRefs.length > 0 && !acknowledged.has('images')) {
      reasons.push(
        translate(locale, 'staging.coverage.blocked.brokenRefs', { count: brokenRefs.length }),
      );
    }
    if (pendingMetrics.length > 0) {
      reasons.push(
        translate(locale, 'staging.coverage.blocked.pendingMetrics', {
          count: pendingMetrics.length,
        }),
      );
    }
    if (unconfirmed === 0 && pendingMetrics.length === 0) {
      reasons.push(translate(locale, 'staging.coverage.blocked.pending'));
    }
  }
  if (report.origin === 'manual' && !options.baselineConfirmed) {
    reasons.push(translate(locale, 'staging.coverage.blocked.baseline'));
  }
  if (options.blockedHint) reasons.push(options.blockedHint);
  return reasons.join(translate(locale, 'staging.coverage.blockedSeparator'));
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

const STRUCTURE_METRICS: readonly CoverageMetric[] = [
  'links',
  'images',
  'tables',
  'tableRows',
  'tableCells',
];

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

/** 引擎必须可追溯：同一份报告的源计数口径由它决定，版本与档位一起显示。 */
function engineLabel(engine: CoverageReport['engine'], t: Translate): string {
  if (!engine) return t('staging.coverage.engineUnknown');
  const name = engine.id === 'builtin' ? t('staging.coverage.engineBuiltin') : 'MinerU';
  return `${name} ${engine.version}${engine.mode ? ` · ${engine.mode}` : ''}`;
}

/** 删除块的位置：内置模式是字符偏移，MinerU 模式是页号 + 坐标。 */
function blockPosition(block: RemovedBlock, t: Translate): string {
  if (block.sourceOffset) {
    return t('staging.coverage.sourceOffset', {
      start: block.sourceOffset[0],
      end: block.sourceOffset[1],
    });
  }
  if (block.page !== undefined) {
    return block.bbox
      ? t('staging.coverage.pageWithBbox', {
          page: block.page,
          bbox: block.bbox.join(','),
        })
      : t('staging.coverage.page', { page: block.page });
  }
  return t('staging.coverage.positionUnknown');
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
  const t = useT();
  const [ackReasons, setAckReasons] = useState<Partial<Record<CoverageMetric, string>>>({});
  const threshold = CLEANING_THRESHOLDS[report.mode] ?? CLEANING_THRESHOLDS.fidelity;
  const removedBlocks = report.removedBlocks ?? [];
  const unmeasured = report.unmeasured ?? [];
  const ackList = report.acknowledged ?? [];
  const gaps = report.limitations ?? [];
  const warnings = report.warnings ?? [];
  const brokenRefs = report.brokenRefs ?? [];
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
    if (metric === 'images' && brokenRefs.length > 0) return true;
    if (!STRUCTURE_METRICS.includes(metric)) return false;
    const ratio = report.ratios[metric];
    // 低于 0.5 或报告没写能力缺口时不可确认；确认只覆盖"转换器已尽力"的缺口。
    return ratio >= STRUCTURE_CONFIRM_MIN_RATIO && ratio < 1 && hasGap(metric);
  });

  return (
    <section className="coverage-report" aria-label={t('staging.coverage.title')}>
      <p className="coverage-report__meta">
        <span
          className={`coverage-report__verdict coverage-report__verdict--${report.verdict}`}
          data-testid="coverage-verdict"
        >
          {t(VERDICT_KEYS[report.verdict])}
        </span>
        <span data-testid="coverage-origin">
          {t(
            report.origin === 'manual'
              ? 'staging.coverage.origin.manual'
              : 'staging.coverage.origin.import',
          )}
        </span>
        <span>
          {t(
            report.mode === 'fidelity'
              ? 'staging.coverage.mode.fidelity'
              : 'staging.coverage.mode.clean',
          )}
        </span>
        <span data-testid="coverage-engine">{engineLabel(report.engine, t)}</span>
      </p>
      <ul className="coverage-ratios" aria-label={t('staging.coverage.ratiosAria')}>
        {METRICS.map((metric) => (
          <li
            key={metric}
            className={
              report.ratios[metric] < threshold[metric]
                ? 'coverage-ratios__item coverage-ratios__item--fail'
                : 'coverage-ratios__item'
            }
          >
            <span className="coverage-ratios__label">{t(METRIC_KEYS[metric])}</span>
            <span data-testid={`coverage-${metric}`}>{percent(report.ratios[metric])}</span>
            <span className="coverage-ratios__threshold">
              {t('staging.coverage.threshold', { value: percent(threshold[metric]) })}
            </span>
          </li>
        ))}
      </ul>
      {failures.length > 0 && (
        <ul
          className="coverage-failures"
          data-testid="coverage-failures"
          aria-label={t('staging.coverage.failuresAria')}
        >
          {failures.map((metric) => (
            <li key={metric}>
              {t(METRIC_KEYS[metric])} {percent(report.ratios[metric])} &lt;{' '}
              {percent(threshold[metric])}
            </li>
          ))}
        </ul>
      )}
      {report.blockTypes && Object.keys(report.blockTypes).length > 0 && (
        <div className="coverage-block-types" data-testid="coverage-block-types">
          <h4 className="coverage-block-types__title">{t('staging.coverage.blockTypesTitle')}</h4>
          <ul
            className="coverage-block-types__list"
            aria-label={t('staging.coverage.blockTypesTitle')}
          >
            {BLOCK_TYPE_ORDER.filter((type) => (report.blockTypes?.[type] ?? 0) > 0).map((type) => (
              <li key={type} data-testid={`coverage-block-type-${type}`}>
                {t('staging.coverage.blockTypeCount', {
                  label: t(BLOCK_TYPE_KEYS[type]),
                  count: report.blockTypes?.[type] ?? 0,
                })}
              </li>
            ))}
          </ul>
        </div>
      )}
      {unmeasured.length > 0 && (
        <ul
          className="coverage-unmeasured"
          data-testid="coverage-unmeasured"
          aria-label={t('staging.coverage.unmeasuredAria')}
        >
          {unmeasured.map((item) => (
            <li key={`${item.metric}-${item.reason}`}>
              {t('staging.coverage.itemWithDetail', {
                label: t(METRIC_KEYS[item.metric]),
                detail: t(UNMEASURED_KEYS[item.reason]),
              })}
            </li>
          ))}
        </ul>
      )}
      {gaps.length > 0 && (
        <ul
          className="coverage-limitations"
          data-testid="coverage-limitations"
          aria-label={t('staging.coverage.limitationsAria')}
        >
          {gaps.map((item) => (
            <li key={`${item.metric}-${item.detail}`}>
              {t('staging.coverage.itemWithDetail', {
                label: t(METRIC_KEYS[item.metric]),
                detail: item.detail,
              })}
            </li>
          ))}
        </ul>
      )}
      {brokenRefs.length > 0 && (
        <div className="coverage-broken-refs" data-testid="coverage-broken-refs">
          <h4 className="coverage-broken-refs__title">
            {t('staging.coverage.brokenRefsTitle', { count: brokenRefs.length })}
          </h4>
          <ul
            className="coverage-broken-refs__list"
            aria-label={t('staging.coverage.brokenRefsAria')}
          >
            {brokenRefs.map((item) => (
              <li key={`${item.kind}-${item.ref}`} data-testid="broken-ref">
                {t('staging.coverage.brokenRefItem', {
                  kind: t(
                    item.kind === 'image'
                      ? 'staging.coverage.brokenRefKind.image'
                      : 'staging.coverage.brokenRefKind.link',
                  ),
                  ref: item.ref,
                  reason: item.reason,
                })}
              </li>
            ))}
          </ul>
        </div>
      )}
      {pendingMetrics.length > 0 && (
        <div className="coverage-ack" data-testid="coverage-ack">
          <h4 className="coverage-ack__title">
            {t('staging.coverage.pendingTitle', { count: pendingMetrics.length })}
          </h4>
          <p className="coverage-ack__hint">{t('staging.coverage.ackHint')}</p>
          <ul className="coverage-ack__list">
            {pendingMetrics.map((metric) => (
              <li key={metric} className="coverage-ack__row" data-testid={`coverage-ack-${metric}`}>
                <span className="coverage-ack__metric">
                  {t(METRIC_KEYS[metric])} {percent(report.ratios[metric])}
                </span>
                <input
                  className="input coverage-ack__reason"
                  aria-label={t('staging.coverage.ackReasonAria', {
                    metric: t(METRIC_KEYS[metric]),
                  })}
                  placeholder={t('staging.coverage.ackReasonPlaceholder')}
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
                  {t('staging.coverage.ackConfirm')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {removedBlocks.length > 0 && (
        <div className="coverage-blocks">
          <h4 className="coverage-blocks__title">
            {t('staging.coverage.removedBlocksTitle', { count: removedBlocks.length })}
          </h4>
          <ul className="coverage-blocks__list">
            {removedBlocks.map((block, index) => (
              <li
                key={`${block.kind}-${block.page ?? 'p'}-${block.sourceOffset?.[0] ?? 'o'}`}
                className="coverage-block"
                data-testid="removed-block"
              >
                <p className="coverage-block__text">{block.text}</p>
                <p className="coverage-block__meta">
                  {block.kind} · {block.reason} · {blockPosition(block, t)}
                  {block.confirmed ? t('staging.coverage.blockConfirmed') : ''}
                </p>
                {(onConfirmBlock || onRestoreBlock) && (
                  <div className="coverage-block__actions">
                    {onConfirmBlock && (
                      <button
                        className="button"
                        disabled={busy || block.confirmed}
                        onClick={() => onConfirmBlock(index)}
                      >
                        {t('common.confirm')}
                      </button>
                    )}
                    {onRestoreBlock && (
                      <button
                        className="button"
                        disabled={busy}
                        onClick={() => onRestoreBlock(index)}
                      >
                        {t('staging.coverage.restoreBlock')}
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
        <ul
          className="coverage-warnings"
          data-testid="coverage-warnings"
          aria-label={t('staging.coverage.warningsAria')}
        >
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
          {t('staging.coverage.baselineCheckbox')}
        </label>
      )}
    </section>
  );
}
