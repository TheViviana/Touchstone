import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { SettingsButton } from './SettingsButton';

test('设置入口在左下角：点开是占位浮层，Esc 与点外部都能收起', async () => {
  render(<SettingsButton />);

  const trigger = screen.getByRole('button', { name: '设置' });
  await userEvent.click(trigger);
  expect(screen.getByRole('dialog', { name: '设置' })).toHaveTextContent('设置项将在后续版本开放');

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();

  await userEvent.click(trigger);
  expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
  await userEvent.click(document.body);
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();
});
