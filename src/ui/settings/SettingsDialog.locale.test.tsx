import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { SettingsDialog } from './SettingsDialog';

function renderDialog() {
  window.localStorage.clear();
  const onPageChange = vi.fn();
  const onClose = vi.fn();
  renderWithServices(
    <SettingsDialog page="general" onPageChange={onPageChange} onClose={onClose} />,
    createTestServices(),
  );
  return { onPageChange, onClose };
}

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
  delete document.documentElement.dataset.locale;
});

test('默认简体：标题、分组导航、页面标签、搜索与底部说明为原有文案', () => {
  renderDialog();
  expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
  expect(screen.getByRole('complementary', { name: '设置分组' })).toBeInTheDocument();
  expect(screen.getByLabelText('搜索设置')).toHaveAttribute('placeholder', '搜索设置');
  expect(screen.getByTestId('settings-nav-general')).toHaveTextContent('通用与个性化');
  expect(screen.getByTestId('settings-nav-general')).toHaveTextContent('名字、问候语与对话历史');
  expect(screen.getByTestId('settings-nav-appearance')).toHaveTextContent('外观与窗口');
  expect(screen.getByTestId('settings-nav-diagnostics')).toHaveTextContent('诊断与维护');
  expect(screen.getByText('工作台')).toBeInTheDocument();
  expect(screen.getByText(/界面偏好即时生效/)).toBeInTheDocument();
});

test('切 English：导航标题、页面标签、搜索占位与底部说明变英文，英文关键词可命中', async () => {
  renderDialog();
  await userEvent.click(screen.getByTestId('general-locale-en'));

  expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
  expect(screen.getByRole('complementary', { name: 'Settings groups' })).toBeInTheDocument();
  const search = screen.getByLabelText('Search settings');
  expect(search).toHaveAttribute('placeholder', 'Search settings');
  expect(screen.getByTestId('settings-nav-general')).toHaveTextContent('General & personalization');
  expect(screen.getByTestId('settings-nav-appearance')).toHaveTextContent('Appearance & window');
  expect(screen.getByTestId('settings-nav-diagnostics')).toHaveTextContent(
    'Diagnostics & maintenance',
  );
  expect(screen.getByText('Workspace')).toBeInTheDocument();
  expect(screen.getByText(/Interface preferences take effect immediately/)).toBeInTheDocument();

  const cases: ReadonlyArray<readonly [string, string]> = [
    ['language', 'general'],
    ['theme', 'appearance'],
    ['editor', 'editor'],
    ['model', 'models'],
    ['image', 'image'],
    ['speech', 'speech'],
    ['rag', 'rag'],
    ['import', 'import'],
    ['prompt', 'prompts'],
    ['skill', 'skills'],
    ['error', 'diagnostics'],
  ];
  for (const [keyword, id] of cases) {
    await userEvent.clear(search);
    await userEvent.type(search, keyword);
    expect(screen.getByTestId(`settings-nav-${id}`)).toBeInTheDocument();
  }

  await userEvent.clear(search);
  await userEvent.type(search, 'language');
  expect(screen.queryByTestId('settings-nav-appearance')).not.toBeInTheDocument();

  await userEvent.clear(search);
  await userEvent.type(search, 'theme');
  expect(screen.getByTestId('settings-nav-appearance')).toBeInTheDocument();
  expect(screen.queryByTestId('settings-nav-general')).not.toBeInTheDocument();

  await userEvent.clear(search);
  await userEvent.type(search, 'zzz-no-match');
  expect(screen.getByText('No matching settings')).toBeInTheDocument();
});

test('切回简体：标题、页面标签、搜索占位与底部说明恢复中文', async () => {
  renderDialog();
  await userEvent.click(screen.getByTestId('general-locale-en'));
  expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();

  await userEvent.click(screen.getByTestId('general-locale-zh-Hans'));
  expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
  expect(screen.getByLabelText('搜索设置')).toHaveAttribute('placeholder', '搜索设置');
  expect(screen.getByTestId('settings-nav-general')).toHaveTextContent('通用与个性化');
  expect(screen.getByTestId('settings-nav-appearance')).toHaveTextContent('外观与窗口');
  expect(screen.getByText(/界面偏好即时生效/)).toBeInTheDocument();
});

test('未注入诊断服务时诊断页给出说明：简体逐字一致，英文 locale 下为英文', () => {
  renderWithServices(
    <SettingsDialog page="diagnostics" onPageChange={vi.fn()} onClose={vi.fn()} />,
    createTestServices(),
  );
  expect(
    screen.getByText('当前环境未注入诊断服务。', { selector: '.settings-hint' }),
  ).toBeInTheDocument();
});

test('英文 locale 下未注入诊断服务提示为英文', () => {
  window.localStorage.clear();
  const services = createTestServices();
  services.locale.set('en');
  renderWithServices(
    <SettingsDialog page="diagnostics" onPageChange={vi.fn()} onClose={vi.fn()} />,
    services,
  );
  expect(
    screen.getByText('The diagnostics service is not available in this environment.', {
      selector: '.settings-hint',
    }),
  ).toBeInTheDocument();
});
