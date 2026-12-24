import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

const renderer = vi.hoisted(() => ({
  attach: vi.fn(),
  detach: vi.fn(),
  setTheme: vi.fn(),
  setVariant: vi.fn(),
}));

vi.mock('./fluidRenderer', () => ({
  getBackdropRenderer: vi.fn(() => renderer),
}));

import { LiquidBackdrop } from './LiquidBackdrop';

test('材质关闭时不渲染画布；开启后挂载并随主题更新', () => {
  const view = render(<LiquidBackdrop enabled={false} theme="dark" />);
  expect(screen.queryByTestId('liquid-backdrop')).toBeNull();
  expect(renderer.attach).not.toHaveBeenCalled();

  view.rerender(<LiquidBackdrop enabled theme="dark" />);
  expect(screen.getByTestId('liquid-backdrop')).toBeInTheDocument();
  expect(renderer.setTheme).toHaveBeenCalledWith('dark');
  expect(renderer.attach).toHaveBeenCalledTimes(1);

  view.rerender(<LiquidBackdrop enabled theme="light" />);
  expect(renderer.setTheme).toHaveBeenLastCalledWith('light');
  expect(renderer.attach).toHaveBeenCalledTimes(1);

  view.unmount();
  expect(renderer.detach).toHaveBeenCalled();
});
