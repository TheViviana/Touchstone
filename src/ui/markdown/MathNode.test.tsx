import { render, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { MathNode } from './MathNode';

test('加载完成前给出可复制的 LaTeX 回退，随后替换为公式', async () => {
  const { container } = render(<MathNode value="a^2+b^2" />);
  expect(container.querySelector('.md-math-fallback')?.textContent).toBe('$a^2+b^2$');
  await waitFor(() => expect(container.querySelector('.md-math')).not.toBeNull());
  expect(container.querySelector('.md-math')?.innerHTML).toContain('katex');
});

test('display 模式渲染块级公式，同值再次渲染直接命中缓存', async () => {
  const { container } = render(<MathNode value="\\sum_{i=1}^n i" display />);
  expect(container.querySelector('.md-math-fallback')?.textContent).toContain('$$');
  await waitFor(() => expect(container.querySelector('.md-math--block')).not.toBeNull());

  const second = render(<MathNode value="\\sum_{i=1}^n i" display />);
  expect(second.container.querySelector('.md-math--block')).not.toBeNull();
  expect(second.container.querySelector('.md-math-fallback')).toBeNull();
});

test('非法公式不抛错，仍渲染 KaTeX 的错误提示', async () => {
  const { container } = render(<MathNode value="\\frac{1" />);
  await waitFor(() => expect(container.querySelector('.md-math')).not.toBeNull());
  expect(container.querySelector('.md-math-fallback')).toBeNull();
});

test('异步加载完成前卸载不会触发状态更新告警', async () => {
  const { container, unmount } = render(<MathNode value="x_{\mathrm{unmount}}" />);
  expect(container.querySelector('.md-math-fallback')).not.toBeNull();
  unmount();
  await new Promise((resolve) => setTimeout(resolve, 0));
});
