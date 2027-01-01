import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, expect, test } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { openSettingsDetail } from '../../test/settings-ui';
import { fakeSettings } from '../../test/settings-button-helpers';
import type { SettingsService } from '@services';
import { SettingsDialog } from './SettingsDialog';
import type { SettingsPage } from './settings-events';

function DialogHarness({ settings }: { settings?: SettingsService } = {}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<SettingsPage>('appearance');
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setPage('appearance');
          setOpen(true);
        }}
      >
        打开设置
      </button>
      {open ? (
        <SettingsDialog
          page={page}
          onPageChange={setPage}
          onClose={() => setOpen(false)}
          settings={settings}
        />
      ) : null}
    </>
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

test('一级分区页签支持方向键、Home、End 切换并保持焦点', async () => {
  renderWithServices(<DialogHarness />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  const generalTab = screen.getByTestId('settings-tab-general');
  generalTab.focus();
  expect(generalTab).toHaveFocus();

  await userEvent.keyboard('{ArrowRight}');
  await waitFor(() => expect(screen.getByTestId('settings-tab-ai')).toHaveFocus());
  expect(screen.getByTestId('settings-tab-ai')).toHaveAttribute('aria-current', 'page');
  expect(await screen.findByTestId('settings-panel-models')).toBeInTheDocument();

  await userEvent.keyboard('{End}');
  await waitFor(() => expect(screen.getByTestId('settings-tab-system')).toHaveFocus());
  expect(await screen.findByTestId('settings-panel-diagnostics')).toBeInTheDocument();

  await userEvent.keyboard('{Home}');
  await waitFor(() => expect(screen.getByTestId('settings-tab-general')).toHaveFocus());
  expect(await screen.findByTestId('settings-panel-language')).toBeInTheDocument();

  await userEvent.keyboard('{ArrowLeft}');
  await waitFor(() => expect(screen.getByTestId('settings-tab-system')).toHaveFocus());

  const systemTab = screen.getByTestId('settings-tab-system');
  systemTab.focus();
  await userEvent.keyboard('a');
  expect(systemTab).toHaveFocus();
  expect(systemTab).toHaveAttribute('aria-current', 'page');
});

test('搜索框空查询展示 ⌘K 提示，输入后切换为清空按钮', async () => {
  renderWithServices(<DialogHarness />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  expect(screen.getByTestId('settings-search-kbd')).toHaveTextContent('⌘K');
  const search = screen.getByLabelText('搜索设置');
  await userEvent.type(search, 'mineru');
  expect(screen.queryByTestId('settings-search-kbd')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '清空搜索' }));
  expect(screen.getByTestId('settings-search-kbd')).toBeInTheDocument();
});

test('回答与生成分区只保留页面级标题，不在卡片内重复标题与说明', async () => {
  renderWithServices(<DialogHarness />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  await openSettingsDetail('chat');
  expect(screen.getAllByText('回答与生成', { selector: '.settings-section__title' })).toHaveLength(
    1,
  );
  const card = screen.getByTestId('chat-prefs-card');
  expect(card.querySelector('.settings-card__head')).toBeNull();
  expect(screen.getByTestId('chat-prefs-reset')).toBeVisible();
  expect(screen.queryByTestId('settings-savebar')).not.toBeInTheDocument();
});

test('配置修改后可放弃更改恢复基线，保存栏随之收起', async () => {
  renderWithServices(
    <DialogHarness
      settings={fakeSettings({ models: ['qwen3-8b'], config: { llmModel: 'qwen3-8b' } })}
    />,
    createTestServices(),
  );
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  await openSettingsDetail('tasks');
  await screen.findByTestId('routing-chat');
  await waitFor(() => expect(screen.getByTestId('routing-chat')).toBeVisible());
  expect(screen.queryByTestId('settings-savebar')).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('对话模型'), 'qwen3-8b');
  expect(screen.getByTestId('routing-chat')).toHaveValue('qwen3-8b');
  expect(await screen.findByTestId('settings-savebar-discard')).toBeVisible();
  expect(screen.getByTestId('settings-savebar-status')).toHaveTextContent('未保存更改');
  await userEvent.click(screen.getByTestId('settings-savebar-discard'));
  expect(screen.getByTestId('routing-chat')).toHaveValue('');
  await waitFor(() => expect(screen.queryByTestId('settings-savebar')).not.toBeInTheDocument());
});
