import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { openSettingsDetail } from '../../test/settings-ui';
import { fakeSettings } from '../../test/settings-button-helpers';
import type { SettingsService } from '@services';
import { SettingsDialog } from './SettingsDialog';
import {
  normalizeSettingsPage,
  requestOpenSettings,
  subscribeOpenSettings,
  type SettingsPage,
} from './settings-events';

function DialogHarness({
  onPageChange,
  settings,
}: {
  onPageChange?: (page: SettingsPage) => void;
  settings?: SettingsService;
} = {}) {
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
          onPageChange={(next) => {
            setPage(next);
            onPageChange?.(next);
          }}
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

test('打开即进入设置页并聚焦弹窗；Esc 关闭后还原焦点，Tab 在弹窗内首尾循环', async () => {
  renderWithServices(<DialogHarness />, createTestServices());
  const trigger = screen.getByRole('button', { name: '打开设置' });
  trigger.focus();
  await userEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: '设置' });
  expect(dialog).toHaveFocus();
  expect(screen.getByTestId('settings-panel-appearance')).toBeInTheDocument();
  expect(screen.queryByTestId('settings-overview')).not.toBeInTheDocument();
  expect(screen.queryByTestId('settings-enter-detail')).not.toBeInTheDocument();
  expect(screen.queryByTestId('settings-back-overview')).not.toBeInTheDocument();

  const tabbables = Array.from(
    dialog.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]'),
  ).filter(
    (element) =>
      !element.hasAttribute('disabled') &&
      element.getAttribute('aria-hidden') !== 'true' &&
      element.closest('[hidden]') === null &&
      element.tabIndex >= 0,
  );
  const first = tabbables[0]!;
  const last = tabbables[tabbables.length - 1]!;
  last.focus();
  fireEvent.keyDown(document, { key: 'Tab' });
  expect(first).toHaveFocus();
  first.focus();
  fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
  expect(last).toHaveFocus();

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

test('分区内小节直接展示紧凑标题与控件，不再出现只读状态条、状态折叠与内页切换键', async () => {
  renderWithServices(<DialogHarness />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));

  expect(screen.getByTestId('settings-panel-appearance')).toBeInTheDocument();
  expect(
    screen.getByText('外观与配色', { selector: '.settings-section__title' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText('主题、主色与辅助色', { selector: '.settings-section__hint' }),
  ).toBeInTheDocument();
  expect(
    screen
      .getByTestId('settings-section-appearance')
      .querySelector('[data-testid="settings-page-effect"]'),
  ).toHaveTextContent('即时生效');
  expect(screen.queryByTestId('settings-status')).not.toBeInTheDocument();
  expect(document.querySelector('[data-testid^="settings-state-"]')).toBeNull();
  expect(screen.queryByTestId('settings-section-nav')).not.toBeInTheDocument();
  expect(screen.getByRole('radio', { name: '浅色' })).toHaveAttribute('aria-checked', 'true');
  expect(
    document.querySelector('[data-search-anchor="card-accent"]')?.closest('[hidden]'),
  ).toBeNull();
});

test('顶部 6 个一级分区页签直接切换，每个分区内展示全部小节且不渲染其他分区', async () => {
  const onPageChange = vi.fn();
  renderWithServices(<DialogHarness onPageChange={onPageChange} />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));

  const tabs = screen.getByTestId('settings-tabs');
  expect(tabs).toHaveAttribute('aria-label', '设置分区');
  expect(tabs.querySelectorAll('.settings-primary-tabs__tab')).toHaveLength(6);
  expect(screen.getByTestId('settings-tab-general')).toHaveAttribute('aria-current', 'page');
  expect(screen.getByTestId('settings-tab-general')).toHaveTextContent('通用');
  expect(screen.getByTestId('settings-panel-language')).toBeInTheDocument();
  expect(screen.getByTestId('settings-panel-appearance')).toBeInTheDocument();
  expect(screen.getByTestId('settings-panel-editor')).toBeInTheDocument();
  expect(screen.queryByTestId('settings-panel-models')).not.toBeInTheDocument();
  expect(screen.queryByTestId('settings-sidebar')).not.toBeInTheDocument();
  expect(document.querySelector('.settings-capsules')).toBeNull();

  await userEvent.click(screen.getByTestId('settings-tab-ai'));
  expect(onPageChange).toHaveBeenLastCalledWith('models');
  expect(screen.getByTestId('settings-panel-models')).toBeInTheDocument();
  expect(screen.getByTestId('settings-panel-tasks')).toBeInTheDocument();
  expect(screen.getByTestId('settings-panel-chat')).toBeInTheDocument();
  expect(screen.queryByTestId('settings-panel-appearance')).not.toBeInTheDocument();
  expect(screen.getByTestId('settings-tab-ai')).toHaveAttribute('aria-current', 'page');
  expect(screen.getByTestId('settings-tab-ai')).toHaveTextContent('模型与问答');

  await userEvent.click(screen.getByTestId('settings-tab-knowledge'));
  expect(onPageChange).toHaveBeenLastCalledWith('rag');
  expect(screen.getByTestId('settings-panel-rag')).toBeInTheDocument();
  expect(screen.getByTestId('settings-panel-import')).toBeInTheDocument();
  expect(screen.queryByTestId('settings-section-nav')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('settings-tab-media'));
  expect(onPageChange).toHaveBeenLastCalledWith('image');
  expect(screen.getByTestId('settings-panel-image')).toBeInTheDocument();
  expect(screen.getByTestId('settings-panel-speech')).toBeInTheDocument();

  await userEvent.click(screen.getByTestId('settings-tab-assistant'));
  expect(onPageChange).toHaveBeenLastCalledWith('prompts');
  expect(screen.getByTestId('settings-panel-prompts')).toBeInTheDocument();
  expect(screen.getByTestId('settings-panel-skills')).toBeInTheDocument();

  await userEvent.click(screen.getByTestId('settings-tab-system'));
  expect(onPageChange).toHaveBeenLastCalledWith('diagnostics');
  expect(screen.getByTestId('settings-panel-diagnostics')).toBeInTheDocument();

  await userEvent.click(screen.getByTestId('settings-tab-general'));
  expect(onPageChange).toHaveBeenLastCalledWith('appearance');
  expect(screen.getByTestId('settings-tab-general')).toHaveAttribute('aria-current', 'page');
});

test('低频附加分组直接常驻展开：标题与说明可见，无需点击即可编辑', async () => {
  renderWithServices(<DialogHarness settings={fakeSettings()} />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));

  await openSettingsDetail('models');
  const modelsCard = screen.getByTestId('settings-card-models-key');
  expect(modelsCard).toHaveTextContent('API Key 与凭据');
  expect(modelsCard).toHaveTextContent('未配置');
  const modelsKeyInput = within(modelsCard).getByLabelText(/API Key/, { selector: 'input' });
  expect(modelsKeyInput.closest('[hidden]')).toBeNull();
  expect(document.querySelector('.settings-fold, .settings-fold__trigger')).toBeNull();

  await openSettingsDetail('image');
  const imageCard = screen.getByTestId('settings-card-image-key');
  expect(
    within(imageCard)
      .getByLabelText(/API Key/, { selector: 'input' })
      .closest('[hidden]'),
  ).toBeNull();

  await openSettingsDetail('speech');
  expect(
    within(screen.getByTestId('settings-card-tts-key'))
      .getByLabelText(/API Key/, { selector: 'input' })
      .closest('[hidden]'),
  ).toBeNull();
  await userEvent.click(screen.getByTestId('speech-tab-stt'));
  expect(
    within(screen.getByTestId('settings-card-stt-key'))
      .getByLabelText(/语音转写 API Key/, { selector: 'input' })
      .closest('[hidden]'),
  ).toBeNull();
});

test('任务路由与索引参数直接展开：控件可见，编辑后出现未保存标记', async () => {
  renderWithServices(
    <DialogHarness settings={fakeSettings({ models: ['qwen3-8b'] })} />,
    createTestServices(),
  );
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));

  await openSettingsDetail('tasks');
  const routingCard = screen.getByTestId('settings-card-routing');
  expect(routingCard).toHaveTextContent('跟随默认');
  expect(document.querySelector('[data-testid^="settings-fold-toggle-"]')).toBeNull();
  const chatSelect = screen.getByLabelText('对话模型');
  await userEvent.selectOptions(chatSelect, 'qwen3-8b');
  expect(
    screen
      .getByTestId('settings-section-tasks')
      .querySelector('[data-testid="settings-page-dirty"]'),
  ).toHaveTextContent('未保存更改');

  await openSettingsDetail('rag');
  const ragCard = screen.getByTestId('settings-card-rag-params');
  expect(ragCard).toBeVisible();
  expect(ragCard).toHaveTextContent('切块');
  expect(document.querySelector('details, .settings-advanced')).toBeNull();
});

test('搜索命中设置项时切换到目标页并高亮锚点', async () => {
  renderWithServices(<DialogHarness settings={fakeSettings()} />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  const search = screen.getByLabelText('搜索设置');
  await userEvent.type(search, 'API Key');
  await userEvent.click(screen.getByTestId('settings-search-result-models-key'));
  expect(await screen.findByTestId('settings-panel-models')).toBeInTheDocument();
  expect(screen.getByTestId('settings-card-models-key')).toBeVisible();
  const target = await waitFor(() => {
    const element = document.querySelector<HTMLElement>('[data-search-anchor="card-models-key"]');
    expect(element).not.toBeNull();
    return element as HTMLElement;
  });
  await waitFor(() => expect(target).toHaveClass('settings-jump-highlight'));
});

test('搜索展示设置项结果，清空、点击与回车都能直接切换到对应页面', async () => {
  const onPageChange = vi.fn();
  renderWithServices(<DialogHarness onPageChange={onPageChange} />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  const search = screen.getByLabelText('搜索设置');
  expect(screen.queryByTestId('settings-search-clear')).not.toBeInTheDocument();

  await userEvent.type(search, 'mineru');
  expect(screen.getByTestId('settings-search-popover')).toBeInTheDocument();
  expect(screen.getByTestId('settings-search-result-import-parsing')).toBeInTheDocument();
  expect(screen.getByTestId('settings-search-result-import-official')).toBeInTheDocument();
  expect(
    screen.getByText('外观与配色', { selector: '.settings-section__title' }),
  ).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '清空搜索' }));
  expect(search).toHaveValue('');
  expect(search).toHaveFocus();
  expect(screen.queryByTestId('settings-search-popover')).not.toBeInTheDocument();
  expect(screen.getByTestId('settings-tab-general')).toHaveAttribute('aria-current', 'page');

  await userEvent.type(search, 'mineru');
  await userEvent.click(screen.getByTestId('settings-search-result-import-parsing'));
  expect(onPageChange).toHaveBeenCalledWith('import');
  expect(search).toHaveValue('');
  expect(screen.getByTestId('settings-panel-import')).toBeInTheDocument();
  expect(
    screen.getByText('文档导入与解析', { selector: '.settings-section__title' }),
  ).toBeInTheDocument();

  await userEvent.type(search, 'mineru');
  await userEvent.keyboard('{Enter}');
  expect(onPageChange).toHaveBeenCalledTimes(2);
  expect(onPageChange).toHaveBeenLastCalledWith('import');
  expect(search).toHaveValue('');
  expect(await screen.findByTestId('settings-panel-import')).toBeInTheDocument();
});

test('详细设置 Esc 先清搜索再关闭；搜索有内容时 Esc 不关闭弹窗', async () => {
  renderWithServices(<DialogHarness />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));

  const search = screen.getByLabelText('搜索设置');
  await userEvent.click(search);
  await userEvent.type(search, 'theme');
  expect(screen.getByTestId('settings-search-popover')).toBeInTheDocument();

  await userEvent.keyboard('{Escape}');
  expect(search).toHaveValue('');
  expect(screen.queryByTestId('settings-search-popover')).not.toBeInTheDocument();
  expect(screen.getByTestId('settings-panel-appearance')).toBeInTheDocument();

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();
});

test('搜索 Esc 先清空查询不关闭弹窗，空查询时再按 Esc 才关闭', async () => {
  renderWithServices(<DialogHarness />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  const search = screen.getByLabelText('搜索设置');
  await userEvent.type(search, 'zzz-no-match');
  expect(screen.getByText('没有匹配的设置项')).toBeInTheDocument();
  await userEvent.keyboard('{Enter}');
  expect(search).toHaveValue('zzz-no-match');

  await userEvent.keyboard('{Escape}');
  expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();
  expect(search).toHaveValue('');

  await userEvent.type(search, 'mineru');
  expect(screen.getByTestId('settings-search-popover')).toBeInTheDocument();
  search.blur();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(search).toHaveValue('');
  expect(screen.queryByTestId('settings-search-popover')).not.toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();
});

test('分区内每个小节都有紧凑标题、用途与生效标记，六个分区承载全部设置', async () => {
  renderWithServices(<DialogHarness settings={fakeSettings()} />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  expect(
    screen.getByText('外观与配色', { selector: '.settings-section__title' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText('主题、主色与辅助色', { selector: '.settings-section__hint' }),
  ).toBeInTheDocument();
  const languageSection = screen.getByTestId('settings-section-language');
  expect(languageSection).toHaveTextContent('语言与个人资料');
  expect(languageSection).toHaveTextContent('按项生效');
  const appearanceSection = screen.getByTestId('settings-section-appearance');
  expect(appearanceSection).toHaveTextContent('外观与配色');
  expect(appearanceSection).toHaveTextContent('即时生效');
  expect(document.querySelectorAll('.settings-primary-tabs__tab')).toHaveLength(6);

  await openSettingsDetail('models');
  expect(screen.getByTestId('settings-section-models')).toHaveTextContent('需保存');
  await openSettingsDetail('tasks');
  expect(screen.getByTestId('settings-section-tasks')).toHaveTextContent('按项生效');
  expect(screen.getByText('改动即保存')).toBeInTheDocument();
  await openSettingsDetail('prompts');
  expect(screen.getByTestId('settings-section-prompts')).toHaveTextContent('按项生效');
});

test('搜索跳转到语音转写 Key 时先切换内页签，再在目标挂载后高亮锚点', async () => {
  renderWithServices(<DialogHarness settings={fakeSettings()} />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  const search = screen.getByLabelText('搜索设置');
  await userEvent.type(search, '语音转写');
  await userEvent.click(screen.getByTestId('settings-search-result-speech-stt-key'));
  expect(await screen.findByTestId('settings-panel-speech')).toBeVisible();
  const target = await waitFor(() => {
    const element = document.querySelector<HTMLElement>('[data-search-anchor="card-stt-key"]');
    expect(element).not.toBeNull();
    return element as HTMLElement;
  });
  await waitFor(() => expect(target).toHaveClass('settings-jump-highlight'));
});

test('搜索跳转高亮目标卡片锚点；高级回答参数与索引参数直接可见', async () => {
  renderWithServices(<DialogHarness />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  const search = screen.getByLabelText('搜索设置');
  await userEvent.type(search, 'greeting');
  await userEvent.click(screen.getByTestId('settings-search-result-language-profile'));
  const target = await waitFor(() => {
    const element = document.querySelector<HTMLElement>('[data-search-anchor="card-profile"]');
    expect(element).not.toBeNull();
    return element as HTMLElement;
  });
  await waitFor(() => expect(target).toHaveClass('settings-jump-highlight'));

  await openSettingsDetail('chat');
  expect(document.querySelector('details, .settings-advanced')).toBeNull();
  const chatAdvanced = document.querySelector<HTMLElement>(
    '[data-search-anchor="card-chat-advanced"]',
  );
  expect(chatAdvanced).not.toBeNull();
  expect(chatAdvanced?.querySelector('input')?.closest('[hidden]')).toBeNull();
  await openSettingsDetail('rag');
  const ragParams = screen.getByTestId('settings-card-rag-params');
  expect(ragParams).toBeVisible();
  expect(ragParams.querySelector('[hidden]')).toBeNull();
  expect(document.querySelector('details, .settings-fold')).toBeNull();
});

test('搜索命中带页签的分区：跳到页面并切换页签、高亮目标卡片后自动消退', async () => {
  renderWithServices(<DialogHarness />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  await userEvent.type(screen.getByLabelText('搜索设置'), 'system prompt');
  await userEvent.click(screen.getByTestId('settings-search-result-prompts-system'));
  expect(await screen.findByTestId('settings-panel-prompts')).toBeInTheDocument();
  expect(screen.getByTestId('prompts-tab-system')).toHaveAttribute('aria-pressed', 'true');
  const target = await waitFor(() => {
    const element = document.querySelector<HTMLElement>(
      '[data-search-anchor="card-system-prompts"]',
    );
    expect(element).not.toBeNull();
    return element as HTMLElement;
  });
  await waitFor(() => expect(target).toHaveClass('settings-jump-highlight'));
  await waitFor(() => expect(target).not.toHaveClass('settings-jump-highlight'), {
    timeout: 3000,
  });
});

test('旧页面标识归一化：general → language、routing → tasks，非法值忽略', () => {
  expect(normalizeSettingsPage('general')).toBe('language');
  expect(normalizeSettingsPage('routing')).toBe('tasks');
  expect(normalizeSettingsPage('language')).toBe('language');
  expect(normalizeSettingsPage('unknown')).toBeNull();
  expect(normalizeSettingsPage(null)).toBeNull();

  const seen: SettingsPage[] = [];
  const unsubscribe = subscribeOpenSettings((page) => seen.push(page));
  requestOpenSettings('general');
  requestOpenSettings('routing');
  requestOpenSettings('chat');
  unsubscribe();
  expect(seen).toEqual(['language', 'tasks', 'chat']);
});

test('搜索支持 combobox 无障碍、方向键循环选择、命中高亮与键盘直达设置页', async () => {
  renderWithServices(<DialogHarness />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));

  const box = screen.getByRole('combobox', { name: '搜索设置' });
  expect(box).toHaveAttribute('aria-expanded', 'false');
  expect(box).toHaveAttribute('aria-controls', 'settings-search-results');
  expect(box).toHaveAttribute('aria-autocomplete', 'list');

  await userEvent.type(box, 'API Key');
  expect(box).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('status')).toHaveTextContent(/个匹配项/);
  expect(document.querySelector('mark.settings-search-mark')).not.toBeNull();
  expect(screen.getByRole('listbox', { name: '搜索结果' })).toBeInTheDocument();

  const options = within(screen.getByRole('listbox', { name: '搜索结果' })).getAllByRole('option');
  expect(options.length).toBeGreaterThan(1);
  expect(options[0]).toHaveAttribute('aria-selected', 'true');
  expect(box).toHaveAttribute('aria-activedescendant', options[0]?.id);

  await userEvent.keyboard('{ArrowDown}');
  expect(options[1]).toHaveAttribute('aria-selected', 'true');
  expect(box).toHaveAttribute('aria-activedescendant', options[1]?.id);

  await userEvent.keyboard('{ArrowDown}');
  await userEvent.keyboard('{ArrowUp}');
  expect(options[1]).toHaveAttribute('aria-selected', 'true');

  await userEvent.keyboard('{ArrowUp}');
  await userEvent.keyboard('{ArrowUp}');
  expect(options[options.length - 1]).toHaveAttribute('aria-selected', 'true');
  await userEvent.keyboard('{ArrowDown}');
  expect(options[0]).toHaveAttribute('aria-selected', 'true');

  await userEvent.keyboard('{Enter}');
  expect(screen.queryByTestId('settings-search-popover')).not.toBeInTheDocument();
  expect(box).toHaveValue('');
  expect(await screen.findByTestId('settings-panel-models')).toBeInTheDocument();
});

test('搜索弹层点外部收起但保留查询，重新聚焦恢复；快捷键聚焦搜索且输入态不劫持斜杠', async () => {
  renderWithServices(<DialogHarness />, createTestServices());
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  const box = screen.getByRole('combobox', { name: '搜索设置' });

  await userEvent.keyboard('/');
  expect(box).toHaveFocus();

  await userEvent.keyboard('{Control>}k{/Control}');
  expect(box).toHaveFocus();
  await userEvent.keyboard('{Meta>}k{/Meta}');
  expect(box).toHaveFocus();

  await userEvent.type(box, '模型');
  expect(screen.getByTestId('settings-search-popover')).toBeInTheDocument();
  await userEvent.keyboard('{Control>}k{/Control}');
  expect(screen.getByTestId('settings-search-popover')).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('settings-panel-appearance'));
  expect(screen.queryByTestId('settings-search-popover')).not.toBeInTheDocument();
  expect(box).toHaveValue('模型');

  await userEvent.click(box);
  expect(screen.getByTestId('settings-search-popover')).toBeInTheDocument();

  await userEvent.click(screen.getByTestId('settings-search-clear'));
  expect(box).toHaveValue('');
  expect(box).toHaveFocus();
  expect(screen.queryByTestId('settings-search-popover')).not.toBeInTheDocument();

  await userEvent.keyboard('{ArrowDown}');
  await userEvent.keyboard('{ArrowUp}');
  expect(screen.queryByTestId('settings-search-popover')).not.toBeInTheDocument();

  await userEvent.type(box, 'a/b');
  expect(box).toHaveValue('a/b');
  expect(screen.queryByTestId('settings-leave-confirm')).not.toBeInTheDocument();
});

test('配置读取失败时只有每个分区首个配置小节展示错误，其余小节不重复提示', async () => {
  renderWithServices(
    <DialogHarness settings={fakeSettings({ loadError: '配置文件损坏' })} />,
    createTestServices(),
  );
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));

  await userEvent.click(screen.getByTestId('settings-tab-ai'));
  await waitFor(() => expect(screen.getAllByText('读取配置失败')).toHaveLength(1));
  expect(
    screen
      .getByTestId('settings-section-tasks')
      .querySelector('[data-testid="settings-panel-routing"]'),
  ).toBeNull();

  await userEvent.click(screen.getByTestId('settings-tab-knowledge'));
  expect(screen.getAllByText('读取配置失败')).toHaveLength(1);

  await userEvent.click(screen.getByTestId('settings-tab-media'));
  expect(screen.getAllByText('读取配置失败')).toHaveLength(1);
  expect(screen.getByTestId('settings-panel-speech')).toBeInTheDocument();
});

test('本地草稿换页后保留、标记未保存，关闭需确认，放弃后草稿清空', async () => {
  renderWithServices(<DialogHarness />, createTestServices());
  const trigger = screen.getByRole('button', { name: '打开设置' });
  await userEvent.click(trigger);
  await openSettingsDetail('language');

  const name = screen.getByLabelText('您的名字');
  expect(name).toHaveValue('');
  await userEvent.type(name, 'Ada');
  expect(
    screen
      .getByTestId('settings-section-language')
      .querySelector('[data-testid="settings-page-dirty"]'),
  ).toHaveTextContent('未保存更改');
  expect(screen.getByTestId('settings-tab-general')).toHaveAttribute('data-dirty', 'true');
  expect(screen.getByTestId('settings-tab-general')).toHaveAccessibleName(/未保存更改/);

  await userEvent.click(screen.getByTestId('settings-tab-ai'));
  await userEvent.click(screen.getByTestId('settings-tab-general'));
  expect(screen.getByLabelText('您的名字')).toHaveValue('Ada');
  expect(screen.getByTestId('settings-page-dirty')).toBeInTheDocument();

  await userEvent.keyboard('{Escape}');
  const confirm = screen.getByRole('alertdialog');
  expect(confirm).toHaveAttribute('aria-modal', 'true');
  expect(screen.getByTestId('settings-leave-confirm')).toHaveTextContent('放弃未保存的更改？');
  expect(screen.getByTestId('settings-confirm-stay')).toHaveFocus();

  await userEvent.keyboard('{Control>}k{/Control}');
  expect(screen.getByTestId('settings-confirm-stay')).toHaveFocus();
  await userEvent.keyboard('{Tab}');
  expect(screen.getByTestId('settings-confirm-discard')).toHaveFocus();
  await userEvent.keyboard('{Tab}');
  expect(screen.getByTestId('settings-confirm-stay')).toHaveFocus();

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByTestId('settings-leave-confirm')).not.toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: '设置' })).toBeInTheDocument();

  await userEvent.keyboard('{Escape}');
  await userEvent.click(screen.getByTestId('settings-confirm-stay'));
  expect(screen.queryByTestId('settings-leave-confirm')).not.toBeInTheDocument();

  await userEvent.keyboard('{Escape}');
  await userEvent.click(screen.getByTestId('settings-confirm-discard'));
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();

  await userEvent.click(trigger);
  expect(screen.queryByTestId('settings-page-dirty')).not.toBeInTheDocument();
  await openSettingsDetail('language');
  expect(screen.getByLabelText('您的名字')).toHaveValue('');
});
