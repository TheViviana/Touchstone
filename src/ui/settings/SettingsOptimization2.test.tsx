import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, expect, test } from 'vitest';
import type { SettingsService } from '@services';
import { renderWithServices } from '../../test/render';
import { fakeSettings } from '../../test/settings-button-helpers';
import { createTestServices } from '../../test/services';
import { openSettingsDetail } from '../../test/settings-ui';
import { GeneralPanel } from './GeneralPanel';
import { PromptsPanel } from './PromptsPanel';
import { SettingsDialog } from './SettingsDialog';
import type { SettingsPage } from './settings-events';
import { SettingsSegmented } from './SettingsSegmented';
import { SkillsPanel } from './SkillsPanel';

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

test('AI 页只保留一条保存栏，可同时放弃模型配置与生成参数草稿', async () => {
  const services = createTestServices();
  renderWithServices(
    <DialogHarness
      settings={fakeSettings({ models: ['qwen3-8b'], config: { llmModel: 'qwen3-8b' } })}
    />,
    services,
  );
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  await openSettingsDetail('chat');
  const temp = screen.getByLabelText('对话温度');
  await userEvent.clear(temp);
  await userEvent.type(temp, '0.8');
  expect(screen.getAllByTestId('settings-savebar')).toHaveLength(1);
  expect(screen.getByTestId('settings-config-save')).toHaveTextContent('保存生成参数');

  await openSettingsDetail('models');
  await userEvent.selectOptions(await screen.findByLabelText('模型提供商'), 'deepseek');
  expect(screen.getAllByTestId('settings-savebar')).toHaveLength(1);
  expect(screen.getByTestId('settings-config-save')).toHaveTextContent('保存设置');
  expect(await screen.findByTestId('settings-savebar-discard')).toBeVisible();
  await userEvent.click(screen.getByTestId('settings-savebar-discard'));
  await waitFor(() => expect(screen.getByLabelText('模型提供商')).toHaveValue('omlx'));
  await waitFor(() => expect(screen.queryByTestId('settings-savebar')).not.toBeInTheDocument());

  await openSettingsDetail('chat');
  expect(screen.getByLabelText('对话温度')).toHaveValue(0.3);
});

test('系统提示词草稿驱动变量预览与来源标签，放弃更改后恢复并清空保存栏', async () => {
  const services = createTestServices();
  renderWithServices(<DialogHarness />, services);
  await userEvent.click(screen.getByRole('button', { name: '打开设置' }));
  await openSettingsDetail('chat');
  const temp = screen.getByLabelText('对话温度');
  await userEvent.clear(temp);
  await userEvent.type(temp, '0.8');
  await waitFor(() =>
    expect(screen.getByTestId('settings-tab-ai')).toHaveAttribute('data-dirty', 'true'),
  );

  await openSettingsDetail('prompts');
  expect(screen.getByTestId('settings-tab-assistant')).not.toHaveAttribute('data-dirty');
  await userEvent.click(screen.getByTestId('prompts-tab-system'));
  expect(screen.getByTestId('prompt-variable-source')).toHaveTextContent('预览模板：内置默认模板');
  const systemPrompt = screen.getByLabelText('系统提示词');
  await userEvent.type(systemPrompt, '你好 {{user_name}}');
  expect(screen.getByTestId('prompt-variable-preview')).toHaveClass('settings-variable-preview');
  expect(screen.getByTestId('prompt-variable-preview')).toHaveTextContent('你好');
  expect(screen.getByTestId('prompt-variable-source')).toHaveTextContent(
    '预览模板：默认系统提示词',
  );
  expect(screen.getByTestId('settings-savebar')).toBeVisible();
  await userEvent.click(screen.getByTestId('settings-savebar-discard'));
  expect(systemPrompt).toHaveValue('');
  expect(screen.getByTestId('prompt-variable-source')).toHaveTextContent('预览模板：内置默认模板');
  await waitFor(() => expect(screen.queryByTestId('settings-savebar')).not.toBeInTheDocument());
});

test('提示词编辑未保存时切换会被拦截，确认后才放弃草稿', async () => {
  const services = createTestServices();
  renderWithServices(<PromptsPanel />, services);
  await userEvent.click(screen.getByTestId('prompt-new'));
  const name = screen.getByTestId('prompt-name');
  await userEvent.type(name, '草稿提示词');
  await userEvent.click(screen.getByTestId('prompt-new'));
  expect(screen.getByTestId('prompt-replace-guard')).toBeVisible();
  expect(name).toHaveValue('草稿提示词');
  await userEvent.click(
    within(screen.getByTestId('prompt-replace-guard')).getByRole('button', { name: '取消' }),
  );
  expect(screen.queryByTestId('prompt-replace-guard')).not.toBeInTheDocument();
  expect(name).toHaveValue('草稿提示词');

  await userEvent.click(screen.getByTestId('prompt-new'));
  expect(screen.getByTestId('prompt-replace-guard')).toBeVisible();
  await userEvent.click(screen.getByTestId('prompt-replace-confirm'));
  expect(screen.queryByTestId('prompt-replace-guard')).not.toBeInTheDocument();
  expect(screen.getByTestId('prompt-name')).toHaveValue('');
});

test('技能编辑未保存时切换会被拦截，确认后才放弃草稿', async () => {
  const services = createTestServices();
  renderWithServices(<SkillsPanel />, services);
  await userEvent.click(screen.getByTestId('skill-new'));
  const name = screen.getByTestId('skill-name');
  await userEvent.type(name, '草稿技能');
  await userEvent.click(screen.getByTestId('skill-new'));
  const guard = screen.getByTestId('skill-replace-guard');
  expect(guard).toBeVisible();
  expect(name).toHaveValue('草稿技能');
  await userEvent.click(within(guard).getByRole('button', { name: '取消' }));
  expect(screen.queryByTestId('skill-replace-guard')).not.toBeInTheDocument();
  expect(name).toHaveValue('草稿技能');
  await userEvent.click(screen.getByTestId('skill-new'));
  expect(screen.getByTestId('skill-replace-guard')).toBeVisible();
  await userEvent.click(screen.getByTestId('skill-replace-confirm'));
  expect(screen.queryByTestId('skill-replace-guard')).not.toBeInTheDocument();
  expect(screen.getByTestId('skill-name')).toHaveValue('');
});

test('通用页语言分段支持方向键切换当前语言', async () => {
  const services = createTestServices();
  renderWithServices(<GeneralPanel />, services);
  const first = screen.getByTestId('general-locale-zh-Hans');
  first.focus();
  expect(first).toHaveAttribute('tabindex', '0');
  await userEvent.keyboard('{ArrowRight}');
  await waitFor(() =>
    expect(screen.getByTestId('general-locale-zh-Hant')).toHaveAttribute('aria-pressed', 'true'),
  );
  expect(services.locale.get()).toBe('zh-Hant');
});

test('删除提示词需要二次确认，取消后条目仍保留', async () => {
  const services = createTestServices();
  renderWithServices(<PromptsPanel />, services);
  const count = screen.getAllByTestId('prompt-item').length;
  const first = screen.getAllByTestId('prompt-item')[0]!;
  await userEvent.click(within(first).getByRole('button', { name: '删除' }));
  expect(screen.getByTestId('prompt-delete-confirm')).toBeVisible();
  await userEvent.click(within(first).getByRole('button', { name: '取消' }));
  expect(screen.queryByTestId('prompt-delete-confirm')).not.toBeInTheDocument();
  expect(screen.getAllByTestId('prompt-item')).toHaveLength(count);
});

test('分段控件与页内页签支持方向键、Home、End 并保持漫游焦点', async () => {
  function SegHarness() {
    const [value, setValue] = useState<'a' | 'b' | 'c'>('a');
    return (
      <SettingsSegmented
        ariaLabel="测试分段"
        value={value}
        onChange={setValue}
        options={[
          { id: 'a', label: '甲' },
          { id: 'b', label: '乙' },
          { id: 'c', label: '丙' },
        ]}
      />
    );
  }
  renderWithServices(<SegHarness />);
  const group = screen.getByRole('radiogroup', { name: '测试分段' });
  const [first, second, third] = within(group).getAllByRole('radio');
  expect(first).toHaveAttribute('tabindex', '0');
  expect(second).toHaveAttribute('tabindex', '-1');
  first!.focus();
  await userEvent.keyboard('{ArrowRight}');
  await waitFor(() => expect(second).toHaveFocus());
  expect(second).toHaveAttribute('aria-checked', 'true');
  expect(second).toHaveAttribute('tabindex', '0');
  expect(first).toHaveAttribute('tabindex', '-1');
  await userEvent.keyboard('{End}');
  await waitFor(() => expect(third).toHaveFocus());
  expect(third).toHaveAttribute('aria-checked', 'true');
  await userEvent.keyboard('{Home}');
  await waitFor(() => expect(first).toHaveFocus());
  expect(first).toHaveAttribute('aria-checked', 'true');

  const tabsServices = createTestServices();
  const { unmount } = renderWithServices(<PromptsPanel />, tabsServices);
  const promptsTab = screen.getByTestId('prompts-tab-prompts');
  promptsTab.focus();
  await userEvent.keyboard('{ArrowRight}');
  await waitFor(() => expect(screen.getByTestId('prompts-tab-memories')).toHaveFocus());
  expect(screen.getByTestId('prompts-tab-memories')).toHaveAttribute('aria-pressed', 'true');
  await userEvent.keyboard('{End}');
  await waitFor(() => expect(screen.getByTestId('prompts-tab-system')).toHaveFocus());
  expect(screen.getByTestId('prompts-tab-system')).toHaveAttribute('aria-pressed', 'true');
  unmount();
});

test('提示词编辑、作用域切换与导入守卫确认，删除当前编辑项后表单复位', async () => {
  const services = createTestServices();
  renderWithServices(<PromptsPanel />, services);
  await userEvent.click(
    within(screen.getAllByTestId('prompt-item')[0]!).getByRole('button', { name: '编辑' }),
  );
  const name = screen.getByTestId('prompt-name');
  await userEvent.clear(name);
  await userEvent.type(name, '草稿提示词');
  await userEvent.click(
    within(screen.getAllByTestId('prompt-item')[1]!).getByRole('button', { name: '编辑' }),
  );
  expect(screen.getByTestId('prompt-replace-guard')).toBeVisible();
  await userEvent.click(screen.getByTestId('prompt-replace-confirm'));
  expect(screen.getByTestId('prompt-name')).not.toHaveValue('草稿提示词');

  const current = screen.getByTestId('prompt-name');
  await userEvent.clear(current);
  await userEvent.type(current, '作用域草稿');
  await userEvent.click(screen.getByTestId('prompts-scope-chat'));
  expect(screen.getByTestId('prompt-replace-guard')).toBeVisible();
  await userEvent.click(screen.getByTestId('prompt-replace-confirm'));
  expect(screen.getByTestId('prompts-scope-chat')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByTestId('prompt-name')).not.toBeInTheDocument();

  const before = services.assistant.promptLibrary.get('chat').length;
  const chatItem = screen.getAllByTestId('prompt-item')[0]!;
  await userEvent.click(within(chatItem).getByRole('button', { name: '编辑' }));
  await userEvent.clear(screen.getByTestId('prompt-name'));
  await userEvent.type(screen.getByTestId('prompt-name'), '待删除');
  await userEvent.click(within(chatItem).getByRole('button', { name: '删除' }));
  await userEvent.click(screen.getByTestId('prompt-delete-confirm'));
  expect(screen.queryByTestId('prompt-name')).not.toBeInTheDocument();
  expect(services.assistant.promptLibrary.get('chat')).toHaveLength(before - 1);
});

test('提示词存在未保存草稿时导入会被拦截，确认后导入并打开表单', async () => {
  const services = createTestServices();
  renderWithServices(<PromptsPanel />, services);
  await userEvent.click(screen.getByTestId('prompt-new'));
  await userEvent.type(screen.getByTestId('prompt-name'), '草稿');
  const file = new File(['# 导入提示\n只输出要点'], '导入.md', { type: 'text/markdown' });
  fireEvent.change(screen.getByTestId('prompt-import'), { target: { files: [file] } });
  expect(await screen.findByTestId('prompt-replace-guard')).toBeVisible();
  expect(screen.getByTestId('prompt-list')).not.toHaveTextContent('导入提示');
  await userEvent.click(screen.getByTestId('prompt-replace-confirm'));
  await waitFor(() => expect(screen.getByTestId('prompt-list')).toHaveTextContent('导入提示'));
  expect(screen.getByTestId('prompt-name')).toHaveValue('导入提示');
});

test('技能编辑与导入守卫确认，删除当前编辑技能后表单复位', async () => {
  const services = createTestServices();
  services.assistant.skillLibrary.save({ name: '甲技能', content: '甲内容' });
  services.assistant.skillLibrary.save({ name: '乙技能', content: '乙内容' });
  renderWithServices(<SkillsPanel />, services);
  await userEvent.click(
    within(screen.getAllByTestId('skill-item')[0]!).getByRole('button', { name: '编辑' }),
  );
  const name = screen.getByTestId('skill-name');
  await userEvent.clear(name);
  await userEvent.type(name, '草稿技能');
  await userEvent.click(
    within(screen.getAllByTestId('skill-item')[1]!).getByRole('button', { name: '编辑' }),
  );
  expect(screen.getByTestId('skill-replace-guard')).toBeVisible();
  await userEvent.click(screen.getByTestId('skill-replace-confirm'));
  expect(screen.getByTestId('skill-name')).not.toHaveValue('草稿技能');

  const second = screen.getAllByTestId('skill-item')[1]!;
  await userEvent.click(within(second).getByRole('button', { name: '删除' }));
  await userEvent.click(screen.getByTestId('skill-delete-confirm'));
  expect(screen.queryByTestId('skill-name')).not.toBeInTheDocument();
  expect(
    services.assistant.skillLibrary.list().filter((item) => item.source === 'manual'),
  ).toHaveLength(1);

  await userEvent.click(screen.getByTestId('skill-new'));
  await userEvent.type(screen.getByTestId('skill-name'), '草稿技能');
  const file = new File(['---\nname: 术语表\n---\n统一译名'], '术语.md', {
    type: 'text/markdown',
  });
  fireEvent.change(screen.getByTestId('skill-import'), { target: { files: [file] } });
  expect(await screen.findByTestId('skill-replace-guard')).toBeVisible();
  await userEvent.click(screen.getByTestId('skill-replace-confirm'));
  await waitFor(() => expect(screen.getByTestId('skill-list')).toHaveTextContent('术语表'));
  expect(screen.getByTestId('skill-name')).toHaveValue('术语表');
});

test('搜索跳转可直达提示词系统提示词页签', async () => {
  const services = createTestServices();
  const { rerender } = renderWithServices(
    <PromptsPanel jumpTab="prompts" jumpNonce={0} />,
    services,
  );
  rerender(<PromptsPanel jumpTab="system" jumpNonce={1} />);
  await waitFor(() =>
    expect(screen.getByTestId('prompts-tab-system')).toHaveAttribute('aria-pressed', 'true'),
  );
});

test('提示词作用域支持方向键切换，回忆删除可取消', async () => {
  const services = createTestServices();
  renderWithServices(<PromptsPanel />, services);
  const editorScope = screen.getByTestId('prompts-scope-editor');
  editorScope.focus();
  await userEvent.keyboard('{ArrowRight}');
  await waitFor(() =>
    expect(screen.getByTestId('prompts-scope-chat')).toHaveAttribute('aria-pressed', 'true'),
  );

  await userEvent.click(screen.getByTestId('prompts-tab-memories'));
  await userEvent.type(screen.getByTestId('memory-input'), '回答保持三段以内');
  await waitFor(() => expect(screen.getByTestId('memory-input')).toHaveValue('回答保持三段以内'), {
    timeout: 5_000,
  });
  await userEvent.click(screen.getByTestId('memory-add'));
  const item = await screen.findByTestId('memory-item');
  await userEvent.click(within(item).getByRole('button', { name: '删除' }));
  expect(screen.getByTestId('memory-delete-confirm')).toBeVisible();
  await userEvent.click(within(item).getByRole('button', { name: '取消' }));
  expect(screen.queryByTestId('memory-delete-confirm')).not.toBeInTheDocument();
  expect(services.assistant.memoryStore.get('chat')).toHaveLength(1);
}, 15_000);
