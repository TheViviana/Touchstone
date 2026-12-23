import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';
import { loadTranslateSettings } from '../reading/translate-settings';
import { SettingsButton } from './SettingsButton';

beforeEach(() => {
  window.localStorage.clear();
});

test('设置入口在左下角：点开是翻译设置，Esc 与点外部都能收起', async () => {
  render(<SettingsButton />);

  const trigger = screen.getByRole('button', { name: '设置' });
  await userEvent.click(trigger);
  expect(screen.getByRole('dialog', { name: '设置' })).toHaveTextContent('翻译方式');

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();

  await userEvent.click(trigger);
  expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
  await userEvent.click(document.body);
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();
});

test('切换翻译方式与目标语言立即落盘', async () => {
  render(<SettingsButton />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));

  await userEvent.click(screen.getByRole('radio', { name: /联网翻译/ }));
  expect(loadTranslateSettings().mode).toBe('online');

  await userEvent.selectOptions(screen.getByLabelText('目标语言'), '日文');
  expect(loadTranslateSettings().targetLang).toBe('日文');
  expect(screen.getByLabelText('目标语言')).toHaveValue('日文');
});
