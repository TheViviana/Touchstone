import { createMemoryJobQueue } from '@adapters';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { TitleBar } from './TitleBar';

test('拖拽区按下左键时调用注入的原生拖拽', async () => {
  const startDragging = vi.fn().mockResolvedValue(undefined);
  render(<TitleBar theme="light" onToggleTheme={() => undefined} onDragStart={startDragging} />);

  fireEvent.pointerDown(screen.getByTestId('titlebar-drag'), { button: 0 });

  await waitFor(() => expect(startDragging).toHaveBeenCalledTimes(1));
});

test('拖拽区带 data-drag-region，且不含按钮', () => {
  render(<TitleBar theme="light" onToggleTheme={() => undefined} />);

  const drag = screen.getByTestId('titlebar-drag');
  expect(drag).toHaveAttribute('data-drag-region', 'true');
  // 顶栏不显示软件名：拖拽区只有空白，且不含任何按钮。
  expect(drag).toHaveTextContent('');
  expect(drag.querySelector('button')).toBeNull();
});

test('主题按钮按当前主题给出相反的切换提示', async () => {
  const toggle = vi.fn();
  const { rerender } = render(<TitleBar theme="light" onToggleTheme={toggle} />);

  expect(screen.getByRole('button', { name: '切换主题' })).toHaveAttribute('title', '切换到深色');
  await userEvent.click(screen.getByRole('button', { name: '切换主题' }));
  expect(toggle).toHaveBeenCalledTimes(1);

  rerender(<TitleBar theme="dark" onToggleTheme={toggle} />);
  expect(screen.getByRole('button', { name: '切换主题' })).toHaveAttribute('title', '切换到浅色');
});

test('注入任务队列后顶栏出现最近任务入口，未注入时不渲染', () => {
  const { unmount } = render(<TitleBar theme="light" onToggleTheme={() => undefined} />);
  expect(screen.queryByRole('button', { name: '最近任务' })).not.toBeInTheDocument();

  unmount();
  const jobs = createMemoryJobQueue({
    clock: { now: () => '2026-12-23T00:00:00.000Z' },
    ids: { next: (prefix: string) => `${prefix}-1` },
  });
  render(<TitleBar theme="light" onToggleTheme={() => undefined} jobs={jobs} />);
  expect(screen.getByRole('button', { name: '最近任务' })).toBeInTheDocument();
});

test('设置入口不在顶栏：顶栏只保留侧栏、主题与任务', () => {
  const panel = { collapsed: false, toggle: () => {} };
  render(<TitleBar theme="light" onToggleTheme={() => {}} sidebar={panel} rail={panel} />);
  expect(screen.queryByRole('button', { name: '设置' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '切换主题' })).toBeInTheDocument();
});

test('侧栏按钮按折叠状态切换图标与标签，并调用注入的开关', async () => {
  const toggleSidebar = vi.fn();
  const toggleRail = vi.fn();
  const { rerender } = render(
    <TitleBar
      theme="light"
      onToggleTheme={() => undefined}
      sidebar={{ collapsed: false, toggle: toggleSidebar }}
      rail={{ collapsed: false, toggle: toggleRail }}
    />,
  );

  await userEvent.click(screen.getByRole('button', { name: '收起知识库' }));
  await userEvent.click(screen.getByRole('button', { name: '收起阅读与审核' }));
  expect(toggleSidebar).toHaveBeenCalledTimes(1);
  expect(toggleRail).toHaveBeenCalledTimes(1);

  rerender(
    <TitleBar
      theme="light"
      onToggleTheme={() => undefined}
      sidebar={{ collapsed: true, toggle: toggleSidebar }}
      rail={{ collapsed: true, toggle: toggleRail }}
    />,
  );
  expect(screen.getByRole('button', { name: '展开知识库' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  expect(screen.getByRole('button', { name: '展开阅读与审核' })).toBeInTheDocument();
});

test('命令面板按钮在右上角，只在传入回调时出现', async () => {
  const onOpenPalette = vi.fn();
  const { rerender } = render(
    <TitleBar theme="light" onToggleTheme={() => {}} onOpenPalette={onOpenPalette} />,
  );

  const trigger = screen.getByRole('button', { name: '命令面板' });
  await userEvent.click(trigger);
  expect(onOpenPalette).toHaveBeenCalledTimes(1);

  rerender(<TitleBar theme="light" onToggleTheme={() => {}} />);
  expect(screen.queryByRole('button', { name: '命令面板' })).not.toBeInTheDocument();
});
