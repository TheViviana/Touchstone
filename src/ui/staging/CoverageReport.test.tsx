import type { CoverageCounts, CoverageReport } from '@kernel';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { CoverageReportView } from './CoverageReport';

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

test('达标报告显示八项比例，进入审核可点击', async () => {
  const onEnterReview = vi.fn();
  render(<CoverageReportView report={report()} onEnterReview={onEnterReview} />);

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

  const button = screen.getByRole('button', { name: '进入审核' });
  expect(button).toBeEnabled();
  await userEvent.click(button);
  expect(onEnterReview).toHaveBeenCalledTimes(1);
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
  expect(screen.getByTestId('enter-review-blocked')).toHaveTextContent('字符');
  expect(screen.getByRole('button', { name: '进入审核' })).toBeDisabled();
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
  expect(screen.getByTestId('enter-review-blocked')).toHaveTextContent('删除块');
  expect(screen.getByRole('button', { name: '进入审核' })).toBeDisabled();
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
  expect(screen.getByTestId('removed-block')).toHaveTextContent('第 2 页');
  expect(screen.getByTestId('removed-block')).toHaveTextContent('10,20,300,40');
});

test('旧报告没有引擎字段时如实标注"引擎未记录"', () => {
  render(<CoverageReportView report={report()} />);

  expect(screen.getByTestId('coverage-engine')).toHaveTextContent('引擎未记录');
});

test('手写笔记需勾选保真基线后才能进入审核', async () => {
  const onEnterReview = vi.fn();
  render(
    <CoverageReportView report={report({ origin: 'manual' })} onEnterReview={onEnterReview} />,
  );

  const button = screen.getByRole('button', { name: '进入审核' });
  expect(button).toBeDisabled();
  expect(screen.getByTestId('enter-review-blocked')).toHaveTextContent('保真基线');

  await userEvent.click(screen.getByRole('checkbox', { name: '我已核对保真基线' }));
  expect(button).toBeEnabled();
  await userEvent.click(button);
  expect(onEnterReview).toHaveBeenCalledTimes(1);
});

test('警告逐条展示，导入来源标注为导入', () => {
  render(<CoverageReportView report={report({ warnings: ['第 3 页无文本层'] })} />);

  expect(screen.getByTestId('coverage-warnings')).toHaveTextContent('第 3 页无文本层');
  expect(screen.getByTestId('coverage-origin')).toHaveTextContent('导入');
});
