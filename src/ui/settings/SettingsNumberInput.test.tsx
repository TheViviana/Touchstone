import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, test } from 'vitest';
import { renderWithServices } from '../../test/render';
import { SettingsNumberInput } from './SettingsNumberInput';

function Harness({ min = 0, max = 2 }: { min?: number; max?: number }) {
  const [value, setValue] = useState(0.3);
  return (
    <>
      <SettingsNumberInput
        min={min}
        max={max}
        step={0.1}
        ariaLabel="数值"
        value={value}
        onChange={setValue}
      />
      <output data-testid="value">{value}</output>
    </>
  );
}

test('清空时保留空草稿不立即回写，失焦后恢复当前值', async () => {
  renderWithServices(<Harness />);
  const input = screen.getByLabelText('数值');
  await userEvent.clear(input);
  expect(input).toHaveValue(null);
  expect(screen.getByTestId('value')).toHaveTextContent('0.3');
  await userEvent.tab();
  expect(input).toHaveValue(0.3);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('越界输入给出范围提示且不提交，失焦后钳制到边界', async () => {
  renderWithServices(<Harness />);
  const input = screen.getByLabelText('数值');
  await userEvent.clear(input);
  await userEvent.type(input, '9');
  expect(screen.getByRole('alert')).toHaveTextContent('请输入 0–2 之间的数值');
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByTestId('value')).toHaveTextContent('0.3');
  await userEvent.tab();
  expect(input).toHaveValue(2);
  expect(screen.getByTestId('value')).toHaveTextContent('2');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('可输入小数并即时提交合法值', async () => {
  renderWithServices(<Harness />);
  const input = screen.getByLabelText('数值');
  await userEvent.clear(input);
  await userEvent.type(input, '0.8');
  expect(input).toHaveValue(0.8);
  expect(screen.getByTestId('value')).toHaveTextContent('0.8');
});
