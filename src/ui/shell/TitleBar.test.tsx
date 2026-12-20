import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { TitleBar } from './TitleBar';

test('拖拽区按下时调用注入的原生拖拽', async () => {
  const startDragging = vi.fn().mockResolvedValue(undefined);
  render(<TitleBar status="测试" onDragStart={startDragging} />);
  fireEvent.pointerDown(screen.getByTestId('titlebar-drag'), { button: 0 });
  await waitFor(() => expect(startDragging).toHaveBeenCalledTimes(1));
});

test('拖拽区带 data-drag-region，状态文本不在拖拽区', () => {
  render(<TitleBar status="测试" />);
  const drag = screen.getByTestId('titlebar-drag');
  expect(drag).toHaveAttribute('data-drag-region', 'true');
  expect(drag).not.toHaveTextContent('测试');
});
