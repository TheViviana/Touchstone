import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { AppearancePanel } from './AppearancePanel';
import { getAppearancePreferences, setAppearancePreferences } from './preferences';

const DEFAULT_APPEARANCE = {
  theme: 'light' as const,
  accent: 'orange' as const,
  secondary: 'blue' as const,
  material: false,
};

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-material');
  document.documentElement.removeAttribute('style');
  setAppearancePreferences(DEFAULT_APPEARANCE);
});

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-material');
  document.documentElement.removeAttribute('style');
});

function renderPanel() {
  const services = createTestServices();
  return { ...renderWithServices(<AppearancePanel />, services), services };
}

test('默认简体：主题、预设色名称与 aria-label 逐字不变', () => {
  renderPanel();
  const panel = screen.getByTestId('settings-panel-appearance');
  expect(panel).toHaveTextContent('主题');
  expect(panel).toHaveTextContent('主色');
  expect(panel).toHaveTextContent('辅助色');
  expect(screen.getByRole('radio', { name: '浅色' })).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: '深色' })).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: '跟随系统' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: '主色' })).toHaveTextContent('默认橙');
  expect(screen.getByRole('combobox', { name: '辅助色' })).toHaveTextContent('钢蓝');
  expect(screen.getByRole('checkbox', { name: /液态玻璃材质/ })).toBeInTheDocument();
  expect(screen.getByLabelText('配色预览')).toBeInTheDocument();
});

test('切换 English：预设色名称与 aria-label 为英文，点击仍按 id 保存到偏好', async () => {
  const { services } = renderPanel();
  act(() => services.locale.set('en'));

  expect(await screen.findByRole('combobox', { name: 'Accent color' })).toHaveTextContent(
    'Default orange',
  );
  expect(screen.getByRole('combobox', { name: 'Secondary color' })).toHaveTextContent('Steel blue');
  expect(screen.getByRole('radio', { name: 'Dark' })).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: /Liquid glass material/ })).toBeInTheDocument();

  await userEvent.click(screen.getByRole('combobox', { name: 'Accent color' }));
  expect(screen.getByRole('option', { name: 'Mist blue' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('option', { name: 'Mist blue' }));
  expect(getAppearancePreferences().accent).toBe('mist');
  expect(window.localStorage.getItem('touchstone.accent')).toBe('mist');
  await userEvent.click(screen.getByRole('combobox', { name: 'Secondary color' }));
  await userEvent.click(screen.getByRole('option', { name: 'Teal' }));
  expect(getAppearancePreferences().secondary).toBe('teal');
  expect(window.localStorage.getItem('touchstone.secondary')).toBe('teal');
  await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
  expect(getAppearancePreferences().theme).toBe('dark');
  expect(window.localStorage.getItem('touchstone.theme')).toBe('dark');

  act(() => services.locale.set('zh-Hans'));
  expect(screen.getByRole('combobox', { name: '主色' })).toHaveTextContent('雾蓝');
});
