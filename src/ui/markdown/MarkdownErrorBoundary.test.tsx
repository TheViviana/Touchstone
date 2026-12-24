import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { MarkdownErrorBoundary } from './MarkdownErrorBoundary';

function Bomb({ shouldThrow }: { shouldThrow: boolean }): React.ReactNode {
  if (shouldThrow) throw new Error('坏 Markdown');
  return <p>正常内容</p>;
}

test('渲染抛错时回退为可复制的纯文本源文', () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  render(
    <MarkdownErrorBoundary source="# 原文 **加粗**">
      <Bomb shouldThrow />
    </MarkdownErrorBoundary>,
  );

  const fallback = screen.getByTestId('markdown-fallback');
  expect(fallback.tagName).toBe('PRE');
  expect(fallback).toHaveTextContent('# 原文 **加粗**');
  expect(screen.getByRole('alert')).toBe(fallback);
  spy.mockRestore();
});

test('源文本更新后自动重试渲染并恢复内容', () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const { rerender } = render(
    <MarkdownErrorBoundary source="旧文本">
      <Bomb shouldThrow />
    </MarkdownErrorBoundary>,
  );
  expect(screen.getByTestId('markdown-fallback')).toHaveTextContent('旧文本');

  rerender(
    <MarkdownErrorBoundary source="新文本">
      <Bomb shouldThrow={false} />
    </MarkdownErrorBoundary>,
  );

  expect(screen.getByText('正常内容')).toBeVisible();
  expect(screen.queryByTestId('markdown-fallback')).not.toBeInTheDocument();
  spy.mockRestore();
});
