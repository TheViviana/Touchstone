import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { SettingsDialog } from './SettingsDialog';
import type { SettingsPage } from './settings-events';

function renderDialog() {
  window.localStorage.clear();
  const onClose = vi.fn();
  function Harness() {
    const [page, setPage] = useState<SettingsPage>('language');
    return <SettingsDialog page={page} onPageChange={setPage} onClose={onClose} />;
  }
  renderWithServices(<Harness />, createTestServices());
  return { onClose };
}

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
  delete document.documentElement.dataset.locale;
});

test('默认简体：标题、六个分区页签与搜索占位为简体文案，不再有侧栏/状态折叠/页脚', async () => {
  renderDialog();
  expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: '设置分区' })).toBeInTheDocument();
  expect(screen.queryByTestId('settings-sidebar')).not.toBeInTheDocument();
  expect(document.querySelector('[data-testid^="settings-state-"]')).toBeNull();
  expect(screen.getByLabelText('搜索设置')).toHaveAttribute('placeholder', '搜索设置');
  expect(screen.getByTestId('settings-tab-general')).toHaveTextContent('通用');
  expect(screen.getByTestId('settings-tab-ai')).toHaveTextContent('模型与问答');
  expect(screen.getByTestId('settings-tab-knowledge')).toHaveTextContent('知识与导入');
  expect(screen.getByTestId('settings-tab-media')).toHaveTextContent('图像与语音');
  expect(screen.getByTestId('settings-tab-assistant')).toHaveTextContent('助手与技能');
  expect(screen.getByTestId('settings-tab-system')).toHaveTextContent('系统与维护');
  expect(screen.queryByText(/各卡片已标注生效方式/)).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('settings-tab-system'));
  expect(screen.getByTestId('settings-tab-system')).toHaveAttribute('aria-current', 'page');
  expect(screen.getByTestId('settings-section-diagnostics')).toBeInTheDocument();
});

test('切 English：分区页签、搜索占位与分区标题变英文，英文关键词可命中', async () => {
  renderDialog();
  await userEvent.click(screen.getByTestId('general-locale-en'));

  expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: 'Settings sections' })).toBeInTheDocument();
  const search = screen.getByLabelText('Search settings');
  expect(search).toHaveAttribute('placeholder', 'Search settings');
  expect(screen.getByTestId('settings-tab-general')).toHaveTextContent('General');
  expect(screen.getByTestId('settings-tab-ai')).toHaveTextContent('Models & answers');
  expect(screen.getByTestId('settings-tab-knowledge')).toHaveTextContent('Knowledge & import');
  expect(screen.getByTestId('settings-tab-media')).toHaveTextContent('Image & speech');
  expect(screen.getByTestId('settings-tab-assistant')).toHaveTextContent('Assistant & skills');
  expect(screen.getByTestId('settings-tab-system')).toHaveTextContent('System & maintenance');
  expect(
    screen.queryByText(/Each card notes when its changes take effect/),
  ).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('settings-tab-system'));
  expect(screen.getByTestId('settings-tab-system')).toHaveAttribute('aria-current', 'page');
  expect(screen.getByTestId('settings-section-diagnostics')).toHaveTextContent(
    'Diagnostics & maintenance',
  );

  const cases: ReadonlyArray<readonly [string, string]> = [
    ['language', 'language-locale'],
    ['theme', 'appearance-theme'],
    ['editor', 'editor-view'],
    ['model', 'models-provider'],
    ['image', 'image-service'],
    ['speech', 'speech-tts'],
    ['rag', 'rag-engine'],
    ['import', 'import-parsing'],
    ['prompt', 'prompts-library'],
    ['skill', 'skills'],
    ['error', 'diagnostics-health'],
  ];
  for (const [keyword, id] of cases) {
    await userEvent.clear(search);
    await userEvent.type(search, keyword);
    expect(screen.getByTestId(`settings-search-result-${id}`)).toBeInTheDocument();
  }

  await userEvent.clear(search);
  await userEvent.type(search, 'theme');
  expect(screen.getByTestId('settings-search-popover')).toBeInTheDocument();

  await userEvent.clear(search);
  await userEvent.type(search, 'zzz-no-match');
  expect(screen.getByText('No matching settings')).toBeInTheDocument();
});

test('切回简体：标题、分区页签与搜索占位恢复中文', async () => {
  renderDialog();
  await userEvent.click(screen.getByTestId('general-locale-en'));
  expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();

  await userEvent.click(screen.getByTestId('general-locale-zh-Hans'));
  expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
  expect(screen.getByLabelText('搜索设置')).toHaveAttribute('placeholder', '搜索设置');
  expect(screen.getByTestId('settings-tab-general')).toHaveTextContent('通用');
  expect(screen.getByTestId('settings-tab-ai')).toHaveTextContent('模型与问答');
  expect(screen.queryByText(/各卡片已标注生效方式/)).not.toBeInTheDocument();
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
