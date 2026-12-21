import { useState } from 'react';
import type { CoverageMetric, CoverageReport } from '@kernel';
import { CLEANING_THRESHOLDS } from '@kernel';

export interface CoverageReportProps {
  report: CoverageReport;
  busy?: boolean;
  /** 外部原因（如未保存修改）也参与禁用，与报告自身的失败原因一起展示。 */
  blockedHint?: string;
  onConfirmBlock?(index: number): void;
  onRestoreBlock?(index: number): void;
  onEnterReview?(): void;
}

const METRICS: readonly CoverageMetric[] = [
  'chars',
  'headings',
  'links',
  'images',
  'tables',
  'footnotes',
];

const METRIC_LABEL: Record<CoverageMetric, string> = {
  chars: '字符',
  headings: '标题',
  links: '链接',
  images: '图片',
  tables: '表格',
  footnotes: '脚注',
};

const VERDICT_LABEL: Record<CoverageReport['verdict'], string> = {
  pass: '通过',
  fail: '不通过',
  'needs-confirmation': '待确认',
};

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

/**
 * 覆盖报告是"进入审核"的唯一依据：比例表、失败项、删除块与警告都照报告原样展示，
 * 判定不达标（或手写笔记未核对保真基线）时按钮禁用，并写明原因。
 */
export function CoverageReportView({
  report,
  busy = false,
  blockedHint,
  onConfirmBlock,
  onRestoreBlock,
  onEnterReview,
}: CoverageReportProps) {
  const [baselineConfirmed, setBaselineConfirmed] = useState(false);
  const threshold = CLEANING_THRESHOLDS[report.mode];
  const failures = METRICS.filter((metric) => report.ratios[metric] < threshold[metric]);
  const unconfirmed = report.removedBlocks.filter((block) => !block.confirmed).length;
  const manualBlocked = report.origin === 'manual' && !baselineConfirmed;

  function blockedReasons(): string[] {
    const reasons: string[] = [];
    if (report.verdict === 'fail') {
      const detail = failures.length
        ? `失败项：${failures.map((metric) => METRIC_LABEL[metric]).join('、')}`
        : '报告未给出失败项';
      reasons.push(`覆盖报告未通过（${detail}），不能进入审核`);
    }
    if (report.verdict === 'needs-confirmation') {
      reasons.push(`还有 ${unconfirmed} 个删除块未确认，不能进入审核`);
    }
    if (manualBlocked) reasons.push('手写笔记需先勾选"我已核对保真基线"，才能进入审核');
    if (blockedHint) reasons.push(blockedHint);
    return reasons;
  }

  const reasons = blockedReasons();
  const blocked = reasons.join('；');

  return (
    <section className="coverage-report" aria-label="覆盖报告">
      <header className="coverage-report__head">
        <h3 className="coverage-report__title">覆盖报告</h3>
        <span
          className={`coverage-report__verdict coverage-report__verdict--${report.verdict}`}
          data-testid="coverage-verdict"
        >
          {VERDICT_LABEL[report.verdict]}
        </span>
      </header>
      <p className="coverage-report__meta">
        <span data-testid="coverage-origin">{report.origin === 'manual' ? '手写' : '导入'}</span>
        <span>{report.mode === 'fidelity' ? '保真模式' : '清洗模式'}</span>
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
      {report.removedBlocks.length > 0 && (
        <div className="coverage-blocks">
          <h4 className="coverage-blocks__title">删除块 {report.removedBlocks.length} 处</h4>
          <ul className="coverage-blocks__list">
            {report.removedBlocks.map((block, index) => (
              <li
                key={`${block.kind}-${block.sourceOffset[0]}`}
                className="coverage-block"
                data-testid="removed-block"
              >
                <p className="coverage-block__text">{block.text}</p>
                <p className="coverage-block__meta">
                  {block.kind} · {block.reason} · 源偏移 {block.sourceOffset[0]}-
                  {block.sourceOffset[1]}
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
      {report.warnings.length > 0 && (
        <ul className="coverage-warnings" data-testid="coverage-warnings" aria-label="导入警告">
          {report.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
      {report.origin === 'manual' && (
        <label className="coverage-baseline">
          <input
            type="checkbox"
            checked={baselineConfirmed}
            onChange={(event) => setBaselineConfirmed(event.target.checked)}
          />
          我已核对保真基线
        </label>
      )}
      <div className="coverage-actions">
        <button
          className="button button--accent"
          disabled={blocked !== '' || busy}
          onClick={onEnterReview}
        >
          进入审核
        </button>
        {blocked !== '' && (
          <p className="coverage-blocked" data-testid="enter-review-blocked" role="status">
            {blocked}
          </p>
        )}
      </div>
    </section>
  );
}
