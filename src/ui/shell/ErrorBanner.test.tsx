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

test('不可重试错误或缺少回调时不显示重试按钮', () => {
  const onRetry = vi.fn();
  const { rerender } = render(
    <ErrorBanner message="配置无效" retryable={false} onRetry={onRetry} />,
  );
  expect(screen.queryByRole('button', { name: '重试' })).not.toBeInTheDocument();

  rerender(<ErrorBanner message="配置无效" retryable />);
  expect(screen.queryByRole('button', { name: '重试' })).not.toBeInTheDocument();
});
