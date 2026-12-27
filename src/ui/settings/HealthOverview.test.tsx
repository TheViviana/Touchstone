import type { HealthReport } from '@kernel';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { HealthOverview } from './HealthOverview';

const REPORT: HealthReport = {
  overall: 'warn',
  items: [
    {
      id: 'consistency',
      label: '数据库与笔记一致性',
      status: 'warn',
      summary: '发现 2 处不一致',
      action: { label: '导出诊断包', kind: 'export' },
    },
    {
      id: 'recovery',
      label: '损坏恢复',
      status: 'ok',
      summary: '未发生损坏恢复',
    },
    {
      id: 'update',
      label: '更新与回滚',
      status: 'fail',
      summary: '无法读取更新与回滚状态',
      action: { label: '查看应用更新', kind: 'check-update' },
    },
  ],
};

test('渲染整体状态与三态条目，并展示一句人话', () => {
  render(<HealthOverview report={REPORT} onAction={vi.fn()} />);

  expect(screen.getByTestId('health-overview')).toBeInTheDocument();
  expect(screen.getByTestId('health-overall')).toHaveTextContent('需要留意');
  expect(screen.getByTestId('health-item-consistency')).toHaveAttribute('data-status', 'warn');
  expect(screen.getByTestId('health-item-consistency')).toHaveTextContent('注意');
  expect(screen.getByTestId('health-item-consistency')).toHaveTextContent('发现 2 处不一致');
  expect(screen.getByTestId('health-item-recovery')).toHaveAttribute('data-status', 'ok');
  expect(screen.getByTestId('health-item-recovery')).toHaveTextContent('正常');
  expect(screen.getByTestId('health-item-update')).toHaveAttribute('data-status', 'fail');
  expect(screen.getByTestId('health-item-update')).toHaveTextContent('异常');
  const failDot = screen
    .getByTestId('health-item-update')
    .querySelector('.health-overview__dot--fail');
  expect(failDot?.className).toContain('settings-diagnostics__dot--warn');
});

test('每个动作按钮触发对应回调；无动作条目与禁用动作不渲染按钮', async () => {
  const onAction = vi.fn();
  render(<HealthOverview report={REPORT} onAction={onAction} disabledActions={['check-update']} />);

  expect(screen.queryByTestId('health-action-recovery')).not.toBeInTheDocument();
  expect(screen.queryByTestId('health-action-update')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('health-action-consistency'));
  expect(onAction).toHaveBeenCalledWith('export');
});
