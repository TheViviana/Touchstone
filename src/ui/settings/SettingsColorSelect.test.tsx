import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { SettingsColorSelect, type SettingsColorOption } from './SettingsColorSelect';

const OPTIONS: readonly SettingsColorOption<string>[] = [
  { id: 'orange', name: '默认橙', color: '#e07a3f' },
  { id: 'mist', name: '雾蓝', color: '#9db7ff' },
  { id: 'moss', name: '苔绿', color: '#6f9a72' },
];

function Harness({
  initial = 'orange',
  onChange,
}: {
  initial?: string;
  onChange?: (v: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <div>
      <button type="button">外部</button>
      <SettingsColorSelect
        testId="color-select"
        ariaLabel="主色"
        value={value}
        options={OPTIONS}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
      />
    </div>
  );
}

test('触发器展示当前颜色的色点与名称，展开后选项包含图标与名称并可选中', async () => {
  const onChange = vi.fn();
  render(<Harness onChange={onChange} />);
  const trigger = screen.getByRole('combobox', { name: '主色' });
  expect(trigger).toHaveTextContent('默认橙');
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(trigger.querySelector('.settings-color-select__dot')).toHaveStyle({
    background: '#e07a3f',
  });

  await userEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  const listbox = screen.getByRole('listbox', { name: '主色' });
  expect(trigger).toHaveAttribute('aria-controls', listbox.id);
  const options = screen.getAllByRole('option');
  expect(options).toHaveLength(3);
  expect(options[0]).toHaveAttribute('aria-selected', 'true');
  expect(options[1]).toHaveTextContent('雾蓝');
  expect(options[1]?.querySelector('.settings-color-select__dot')).toHaveStyle({
    background: '#9db7ff',
  });

  await userEvent.click(screen.getByRole('option', { name: '雾蓝' }));
  expect(onChange).toHaveBeenCalledWith('mist');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  expect(trigger).toHaveTextContent('雾蓝');
});

test('未知初始值回退首个选项；键盘方向键循环、Enter/Space 打开、Esc 关闭并回到触发器', async () => {
  render(<Harness initial="unknown" />);
  const trigger = screen.getByRole('combobox', { name: '主色' });
  expect(trigger).toHaveTextContent('默认橙');

  trigger.focus();
  await userEvent.keyboard('{ArrowDown}');
  expect(screen.getByRole('option', { name: '默认橙' })).toHaveFocus();
  await userEvent.keyboard('{ArrowDown}');
  expect(screen.getByRole('option', { name: '雾蓝' })).toHaveFocus();
  await userEvent.keyboard('{ArrowUp}');
  expect(screen.getByRole('option', { name: '默认橙' })).toHaveFocus();
  await userEvent.keyboard('{ArrowUp}');
  expect(screen.getByRole('option', { name: '苔绿' })).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();

  await userEvent.keyboard('{Enter}');
  expect(screen.getByRole('listbox')).toBeInTheDocument();
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

  await userEvent.keyboard(' ');
  expect(screen.getByRole('listbox')).toBeInTheDocument();
  await userEvent.keyboard('{ArrowDown}');
  await userEvent.keyboard('{Tab}');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
});

test('再次点击触发器收起、点击外部关闭、触发器 Esc 关闭', async () => {
  render(<Harness />);
  const trigger = screen.getByRole('combobox', { name: '主色' });

  await userEvent.click(trigger);
  expect(screen.getByRole('listbox')).toBeInTheDocument();
  await userEvent.click(trigger);
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

  await userEvent.click(trigger);
  await userEvent.click(screen.getByRole('button', { name: '外部' }));
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

  await userEvent.click(trigger);
  trigger.focus();
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
});
