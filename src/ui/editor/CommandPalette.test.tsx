import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { CommandPalette, filterActions, type PaletteAction } from './CommandPalette';

function actions(): PaletteAction[] {
  return [
    { id: 'save', title: '保存笔记', hint: 'Mod-S', run: vi.fn() },
    { id: 'theme', title: '切换主题', run: vi.fn() },
    { id: 'new', title: '新建笔记', hint: 'Mod-N', run: vi.fn() },
  ];
}

test('按标题与提示做包含/子序列过滤', () => {
  const list = actions();
  expect(filterActions(list, '主题').map((item) => item.id)).toEqual(['theme']);
  expect(filterActions(list, 'modn').map((item) => item.id)).toEqual(['new']);
  expect(filterActions(list, '')).toHaveLength(3);
});

test('回车执行当前项并关闭面板', async () => {
  const list = actions();
  const onClose = vi.fn();
  render(<CommandPalette actions={list} onClose={onClose} />);
  const input = screen.getByLabelText('命令');
  await userEvent.type(input, '保存');
  await userEvent.keyboard('{Enter}');
  expect(list[0]?.run).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalled();
});

test('方向键移动选中项，Esc 关闭', async () => {
  const list = actions();
  const onClose = vi.fn();
  render(<CommandPalette actions={list} onClose={onClose} />);
  const input = screen.getByLabelText('命令');
  await userEvent.type(input, '笔记');
  await userEvent.keyboard('{ArrowDown}{Enter}');
  expect(list[2]?.run).toHaveBeenCalledTimes(1);
  await userEvent.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalled();
});

test('无匹配时给出空态而不是空白列表', async () => {
  render(<CommandPalette actions={actions()} onClose={() => {}} />);
  await userEvent.type(screen.getByLabelText('命令'), '不存在命令xyz');
  expect(screen.getByText('没有匹配的命令。')).toBeInTheDocument();
});
