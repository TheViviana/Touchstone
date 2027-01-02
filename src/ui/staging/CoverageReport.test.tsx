import type { CoverageCounts, CoverageReport } from '@kernel';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { CoverageReportView, enterReviewBlocked } from './CoverageReport';

const FULL: CoverageCounts = {
  chars: 120,
  headings: 3,
  links: 2,
  images: 1,
  tables: 1,
  tableRows: 2,
  tableCells: 6,
  footnotes: 2,
};
const ONE: CoverageCounts = {
  chars: 1,
  headings: 1,
  links: 1,
  images: 1,
  tables: 1,
  tableRows: 1,
  tableCells: 1,
  footnotes: 1,
};

function report(overrides: Partial<CoverageReport> = {}): CoverageReport {
  return {
    noteId: 'note-1',
    mode: 'fidelity',
    origin: 'import',
    source: FULL,
    output: FULL,
    ratios: ONE,
    unmeasured: [],
    acknowledged: [],
    limitations: [],
    removedBlocks: [],
    warnings: [],
    verdict: 'pass',
    ...overrides,
  };
}

test('达标报告显示八项比例，且没有阻断原因', () => {
  render(<CoverageReportView report={report()} />);

  expect(screen.getByTestId('coverage-chars')).toHaveTextContent('100.0%');
  expect(screen.getByTestId('coverage-headings')).toHaveTextContent('100.0%');
  expect(screen.getByTestId('coverage-links')).toHaveTextContent('100.0%');
  expect(screen.getByTestId('coverage-images')).toHaveTextContent('100.0%');
  expect(screen.getByTestId('coverage-tables')).toHaveTextContent('100.0%');
  expect(screen.getByTestId('coverage-tableRows')).toHaveTextContent('100.0%');
  expect(screen.getByTestId('coverage-tableCells')).toHaveTextContent('100.0%');
  expect(screen.getByTestId('coverage-footnotes')).toHaveTextContent('100.0%');
  expect(screen.getByTestId('coverage-verdict')).toHaveTextContent('通过');
  expect(screen.queryByTestId('coverage-failures')).not.toBeInTheDocument();
  expect(enterReviewBlocked(report())).toBe('');
});

test('不达标报告禁用进入审核并写明失败项与阈值', () => {
  render(
    <CoverageReportView
      report={report({
        output: { ...FULL, chars: 118 },
        ratios: { ...ONE, chars: 0.983 },
        verdict: 'fail',
      })}
    />,
  );

  expect(screen.getByTestId('coverage-verdict')).toHaveTextContent('不通过');
  const failures = screen.getByTestId('coverage-failures');
  expect(failures).toHaveTextContent('字符');
  expect(failures).toHaveTextContent('98.3%');
  expect(failures).toHaveTextContent('99.9%');
  expect(
    enterReviewBlocked(
      report({
        output: { ...FULL, chars: 118 },
        ratios: { ...ONE, chars: 0.983 },
        verdict: 'fail',
      }),
    ),
  ).toContain('字符');
});

test('待确认删除块禁用进入审核，确认与恢复都按索引回调', async () => {
  const onConfirmBlock = vi.fn();
  const onRestoreBlock = vi.fn();
  render(
    <CoverageReportView
      report={report({
        mode: 'clean',
        ratios: { ...ONE, tables: 0.5 },
        removedBlocks: [
          {
            kind: 'table',
            text: '| 项目 | 频率 |',
            sourceOffset: [12, 40],
            reason: '重复表头',
            confirmed: false,
          },
        ],
        verdict: 'needs-confirmation',
      })}
      onConfirmBlock={onConfirmBlock}
      onRestoreBlock={onRestoreBlock}
    />,
  );

  expect(screen.getByTestId('coverage-verdict')).toHaveTextContent('待确认');
  expect(
    enterReviewBlocked(
      report({
        mode: 'clean',
        ratios: { ...ONE, tables: 0.5 },
        removedBlocks: [
          {
            kind: 'table',
            text: '| 项目 | 频率 |',
            sourceOffset: [12, 40],
            reason: '重复表头',
            confirmed: false,
          },
        ],
        verdict: 'needs-confirmation',
      }),
    ),
  ).toContain('删除块');
  expect(screen.getByTestId('removed-block')).toHaveTextContent('重复表头');
  expect(screen.getByTestId('removed-block')).toHaveTextContent('12-40');

  await userEvent.click(screen.getByRole('button', { name: '确认' }));
  expect(onConfirmBlock).toHaveBeenCalledWith(0);
  await userEvent.click(screen.getByRole('button', { name: '恢复' }));
  expect(onRestoreBlock).toHaveBeenCalledWith(0);
});

test('没有回调时删除块只读展示，不渲染操作按钮', () => {
  render(
    <CoverageReportView
      report={report({
        removedBlocks: [
          {
            kind: 'footnote',
            text: '[^1]: 备份说明',
            sourceOffset: [0, 12],
            reason: '脚注无法定位',
            confirmed: false,
          },
        ],
        verdict: 'needs-confirmation',
      })}
    />,
  );

  expect(screen.getByTestId('removed-block')).toHaveTextContent('脚注无法定位');
  expect(screen.queryByRole('button', { name: '确认' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '恢复' })).not.toBeInTheDocument();
});

test('MinerU 报告显示引擎档位与删除块的页号坐标', () => {
  render(
    <CoverageReportView
      report={report({
        engine: { id: 'mineru', version: '2.1.0', mode: 'pipeline' },
        removedBlocks: [
          {
            kind: 'header',
            text: '页眉',
            page: 2,
            bbox: [10, 20, 300, 40],
            reason: '页眉页脚不进入正文',
            confirmed: false,
          },
        ],
        verdict: 'needs-confirmation',
      })}
    />,
  );

  expect(screen.getByTestId('coverage-engine')).toHaveTextContent('MinerU 2.1.0 · pipeline');
  expect(screen.getAllByTestId('removed-block')[0]).toHaveTextContent('第 2 页');
  expect(screen.getByTestId('removed-block')).toHaveTextContent('10,20,300,40');
});

test('旧报告没有引擎字段时如实标注"引擎未记录"', () => {
  render(<CoverageReportView report={report()} />);

  expect(screen.getByTestId('coverage-engine')).toHaveTextContent('引擎未记录');
});

test('手写笔记未勾选保真基线时给出阻断原因，勾选后解除', async () => {
  const onBaselineToggle = vi.fn();
  const manual = report({ origin: 'manual' });
  render(
    <CoverageReportView
      report={manual}
      baselineConfirmed={false}
      onBaselineToggle={onBaselineToggle}
    />,
  );

  expect(enterReviewBlocked(manual, { baselineConfirmed: false })).toContain('保真基线');
  expect(enterReviewBlocked(manual, { baselineConfirmed: true })).toBe('');

  await userEvent.click(screen.getByRole('checkbox', { name: '我已核对保真基线' }));
  expect(onBaselineToggle).toHaveBeenCalledWith(true);
});

test('警告逐条展示，导入来源标注为导入', () => {
  render(<CoverageReportView report={report({ warnings: ['第 3 页无文本层'] })} />);

  expect(screen.getByTestId('coverage-warnings')).toHaveTextContent('第 3 页无文本层');
  expect(screen.getByTestId('coverage-origin')).toHaveTextContent('导入');
});

test('旧版缺失可选字段、未知模式、缺省引擎档位与无坐标删除块都有兜底', () => {
  const legacy = {
    mode: 'legacy',
    origin: 'import',
    output: { ...FULL, images: 0 },
    ratios: {
      chars: 0.5,
      headings: 0.5,
      images: 0.5,
      tables: 0.5,
      tableRows: 0.5,
      tableCells: 0.5,
      footnotes: 0.5,
    },
    verdict: 'needs-confirmation',
    unmeasured: [
      { metric: 'links', reason: 'unreachable' },
      { metric: 'images', reason: 'absent' },
      { metric: 'footnotes', reason: 'absent' },
    ],
    acknowledged: [{ metric: 'footnotes', reason: '已确认', confirmedAt: '2026-12-24' }],
    removedBlocks: [
      { kind: 'header', text: '页眉', page: 2, reason: '页眉', confirmed: false },
      { kind: 'footer', text: '页脚', reason: '未定位', confirmed: false },
    ],
    engine: { id: 'builtin', version: '1.0.0' },
  } as unknown as CoverageReport;

  render(<CoverageReportView report={legacy} />);

  expect(screen.getByTestId('coverage-engine')).toHaveTextContent('内置解析 1.0.0');
  expect(screen.getAllByTestId('removed-block')[0]).toHaveTextContent('第 2 页');
  expect(screen.getAllByTestId('removed-block')[1]).toHaveTextContent('位置未记录');
  expect(enterReviewBlocked(legacy, { blockedHint: '先保存' })).toContain('先保存');
  expect(enterReviewBlocked(legacy)).not.toBe('');
});

test('阻断原因覆盖不同分支：无失败项细节、指标未确认与外部原因', () => {
  expect(enterReviewBlocked(report({ verdict: 'fail', ratios: { ...ONE } }))).toContain(
    '报告未给出失败项',
  );

  expect(
    enterReviewBlocked(
      report({ mode: 'clean', verdict: 'needs-confirmation', ratios: { ...ONE } }),
    ),
  ).toContain('报告待确认');

  expect(
    enterReviewBlocked(
      report({
        mode: 'clean',
        verdict: 'needs-confirmation',
        ratios: { ...ONE, images: 0.5 },
        limitations: [{ metric: 'images', detail: '外链图片无法下载' }],
      }),
    ),
  ).toContain('覆盖指标未确认');

  expect(enterReviewBlocked(report(), { blockedHint: '有未保存修改' })).toContain('有未保存修改');
});

test('断图引用逐条展示引用与原因，未确认 images 时阻断进入审核', async () => {
  const onAcknowledge = vi.fn();
  const broken = report({
    brokenRefs: [
      { kind: 'image', ref: 'images/missing.png', reason: '引用的图片不在本次落盘资产中' },
      { kind: 'link', ref: 'missing.md', reason: '引用的附件不存在' },
    ],
    verdict: 'needs-confirmation',
  });
  render(<CoverageReportView report={broken} onAcknowledge={onAcknowledge} />);

  const section = screen.getByTestId('coverage-broken-refs');
  expect(section).toHaveTextContent('断图/失效引用 2 处');
  expect(screen.getAllByTestId('broken-ref')[0]).toHaveTextContent(
    '图片 images/missing.png：引用的图片不在本次落盘资产中',
  );
  expect(screen.getAllByTestId('broken-ref')[1]).toHaveTextContent(
    '链接 missing.md：引用的附件不存在',
  );
  expect(enterReviewBlocked(broken)).toContain('断图/失效引用');
  expect(enterReviewBlocked(broken)).toContain('覆盖指标未确认');

  const acknowledged = report({
    brokenRefs: broken.brokenRefs,
    acknowledged: [{ metric: 'images', reason: '确认断图', confirmedAt: '2027-01-02' }],
  });
  expect(enterReviewBlocked(acknowledged)).toBe('');
});

test('覆盖报告展示按块类型计数小节（含未知类型）', () => {
  render(
    <CoverageReportView
      report={report({
        blockTypes: { text: 3, heading: 1, unknown: 2 },
      })}
    />,
  );
  const section = screen.getByTestId('coverage-block-types');
  expect(section).toHaveTextContent('按块类型计数');
  expect(screen.getByTestId('coverage-block-type-text')).toHaveTextContent('正文：3 块');
  expect(screen.getByTestId('coverage-block-type-heading')).toHaveTextContent('标题：1 块');
  expect(screen.getByTestId('coverage-block-type-unknown')).toHaveTextContent('未知类型：2 块');
  expect(screen.queryByTestId('coverage-block-type-table')).toBeNull();
});
