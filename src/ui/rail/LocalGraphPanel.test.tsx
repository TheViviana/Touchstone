import type { LocalGraph } from '@kernel';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { LocalGraphPanel } from './LocalGraphPanel';

const graph: LocalGraph = {
  nodes: [
    { id: 'a', title: '中心笔记', ring: 0, x: 50, y: 50 },
    { id: 'b', title: '一个很长的直接关联标题', ring: 1, x: 50, y: 20 },
    { id: 'c', title: '二度', ring: 2, x: 90, y: 50 },
  ],
  edges: [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
    { from: 'a', to: 'ghost' },
  ],
};

test('没有关联笔记时只给提示，不画空画布', () => {
  const { container } = render(
    <LocalGraphPanel
      graph={{ nodes: [{ id: 'a', title: 'A', ring: 0, x: 50, y: 50 }], edges: [] }}
      onOpenNote={() => undefined}
    />,
  );
  expect(screen.getByText(/还没有关联笔记/)).toBeInTheDocument();
  expect(container.querySelector('svg')).toBeNull();
});

test('画布按真实边绘制，缺失节点的边被跳过', () => {
  const { container } = render(<LocalGraphPanel graph={graph} onOpenNote={() => undefined} />);
  expect(container.querySelectorAll('.graph__edge')).toHaveLength(2);
  expect(container.querySelectorAll('.graph__node')).toHaveLength(3);
  expect(screen.getByText('直接关联 1 · 二度关联 1')).toBeInTheDocument();
  // 长标题在画布里截断，完整标题留在无障碍名称与 title 提示里。
  expect(screen.getByText('一个很长的…')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: '打开笔记：一个很长的直接关联标题' }),
  ).toBeInTheDocument();
});

test('节点支持 Enter 与空格打开，其他键不触发', async () => {
  const onOpenNote = vi.fn();
  render(<LocalGraphPanel graph={graph} onOpenNote={onOpenNote} />);
  const node = screen.getByRole('button', { name: '打开笔记：二度' });
  node.focus();

  await userEvent.keyboard('{Enter}');
  expect(onOpenNote).toHaveBeenCalledWith('c');

  await userEvent.keyboard(' ');
  expect(onOpenNote).toHaveBeenCalledTimes(2);

  await userEvent.keyboard('{Escape}');
  expect(onOpenNote).toHaveBeenCalledTimes(2);

  // 中心节点只表示当前笔记，键盘事件不跳转。
  fireEvent.keyDown(screen.getByRole('img', { name: '当前笔记：中心笔记' }), { key: 'Enter' });
  expect(onOpenNote).toHaveBeenCalledTimes(2);
});
