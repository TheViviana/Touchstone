import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { ErrorBanner } from './ErrorBanner';

test('可重试错误渲染重试按钮，点击触发回调', async () => {
  const onRetry = vi.fn();
  render(<ErrorBanner message="模型服务繁忙" retryable onRetry={onRetry} />);

  expect(screen.getByRole('alert')).toHaveTextContent('模型服务繁忙');
  await userEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(onRetry).toHaveBeenCalledTimes(1);
});

test('带错误码时显示错误码与指导动作，点击动作触发回调', async () => {
  const onAction = vi.fn();
  render(<ErrorBanner message="写入失败" code="DISK_FULL" onAction={onAction} />);
  expect(screen.getByTestId('error-code')).toHaveTextContent('DISK_FULL');
  expect(screen.getByRole('alert')).toHaveTextContent('磁盘空间不足');
  await userEvent.click(screen.getByRole('button', { name: '清理磁盘后重试' }));
  expect(onAction).toHaveBeenCalledTimes(1);
});

test('未知错误码保持原始消息且可覆盖动作文案', () => {
  render(
    <ErrorBanner
      message="未知故障"
      code="SOMETHING_NEW"
      actionLabel="查看日志"
      onAction={vi.fn()}
    />,
  );
  expect(screen.getByTestId('error-code')).toHaveTextContent('SOMETHING_NEW');
  expect(screen.getByRole('alert')).toHaveTextContent('未知故障');
  expect(screen.getByRole('button', { name: '查看日志' })).toBeInTheDocument();
});

test('不可重试错误或缺少回调时不显示重试按钮', () => {
  const onRetry = vi.fn();
  const { rerender } = render(
    <ErrorBanner message="配置无效" retryable={false} onRetry={onRetry} />,
  );
  expect(screen.queryByRole('button', { name: '重试' })).not.toBeInTheDocument();

  rerender(<ErrorBanner message="配置无效" retryable />);
  expect(screen.queryByRole('button', { name: '重试' })).not.toBeInTheDocument();
});

test('动作按钮缺少文案时回落为「处理」', () => {
  render(<ErrorBanner message="未知故障" onAction={vi.fn()} />);
  expect(screen.getByRole('button', { name: '处理' })).toBeInTheDocument();
});
