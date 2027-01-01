import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { openSettingsDetail } from '../../test/settings-ui';
import { createTestServices } from '../../test/services';
import { SettingsButton } from '../shell/SettingsButton';
import { DataMaintenance } from './DataMaintenance';
import { GeneralPanel } from './GeneralPanel';
import { PromptsPanel } from './PromptsPanel';
import { SkillsPanel } from './SkillsPanel';

const services = createTestServices();
const { memoryStore, profileStore, promptLibrary, skillLibrary } = services.assistant;
const render = (ui: ReactElement) => renderWithServices(ui, services);

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

test('GeneralPanel 保存名字与问候语、预览与还原', async () => {
  render(<GeneralPanel />);
  expect(screen.getByTestId('general-greeting-preview')).toHaveTextContent(
    '你好，今天想整理什么？',
  );
  await userEvent.type(screen.getByTestId('general-profile-name'), 'TheViviana');
  await userEvent.clear(screen.getByTestId('general-greeting'));
  fireEvent.change(screen.getByTestId('general-greeting'), {
    target: { value: '你好，{{name}}' },
  });
  expect(screen.getByTestId('general-greeting-preview')).toHaveTextContent('你好，TheViviana');
  expect(screen.getByTestId('general-profile-save')).toBeEnabled();

  await userEvent.click(screen.getByTestId('general-profile-reset'));
  expect(screen.getByTestId('general-profile-name')).toHaveValue('');
  expect(screen.getByTestId('general-profile-save')).toBeDisabled();

  await userEvent.type(screen.getByTestId('general-profile-name'), 'TheViviana');
  await userEvent.click(screen.getByTestId('general-profile-save'));
  expect(profileStore.get().name).toBe('TheViviana');
  expect(screen.getByRole('status')).toHaveTextContent('已保存');
});

test('DataMaintenance 二次确认清空对话并提示结果', async () => {
  const onClearChats = vi.fn();
  render(<DataMaintenance onClearChats={onClearChats} />);
  await userEvent.click(screen.getByTestId('general-clear-chats'));
  expect(onClearChats).not.toHaveBeenCalled();
  expect(screen.getByTestId('general-clear-chats')).toHaveTextContent('确认清空全部对话');
  await userEvent.click(screen.getByRole('button', { name: '取消' }));
  expect(screen.getByTestId('general-clear-chats')).toHaveTextContent('清空对话历史');
  await userEvent.click(screen.getByTestId('general-clear-chats'));
  await userEvent.click(screen.getByTestId('general-clear-chats'));
  expect(onClearChats).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('status')).toHaveTextContent('已清空全部对话历史');
});

test('DataMaintenance 重新打开初始引导：清掉引导偏好并通知应用壳', async () => {
  window.localStorage.setItem('touchstone.onboarding', 'done');
  const listener = vi.fn();
  window.addEventListener('touchstone:restart-onboarding', listener);
  render(<DataMaintenance />);
  await userEvent.click(screen.getByTestId('general-restart-onboarding'));
  expect(window.localStorage.getItem('touchstone.onboarding')).toBeNull();
  expect(listener).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('general-restart-message')).toHaveTextContent('已重新打开首次使用引导');
  window.removeEventListener('touchstone:restart-onboarding', listener);
});

test('DataMaintenance 未注入会话清理时提示无法清空', async () => {
  render(<DataMaintenance />);
  await userEvent.click(screen.getByTestId('general-clear-chats'));
  await userEvent.click(screen.getByTestId('general-clear-chats'));
  expect(screen.getByRole('status')).toHaveTextContent('当前环境未注入对话会话');
});

test('PromptsPanel 两套范围独立：新建、编辑、删除、导入 .md 与回忆收集', async () => {
  render(<PromptsPanel />);
  expect(screen.getByTestId('prompt-list').querySelectorAll('li')).toHaveLength(2);
  expect(screen.queryByTestId('prompt-name')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('prompts-scope-chat'));
  expect(screen.getByTestId('prompt-list')).toHaveTextContent('严谨引用');

  await userEvent.click(screen.getByTestId('prompt-new'));
  await userEvent.click(screen.getByTestId('prompt-save'));
  expect(screen.getByRole('alert')).toHaveTextContent('Prompt name and content cannot be empty');

  await userEvent.type(screen.getByTestId('prompt-name'), '我的问答提示');
  await userEvent.type(screen.getByTestId('prompt-description'), '常用约束');
  await userEvent.type(screen.getByTestId('prompt-content'), '先结论后证据');
  await userEvent.click(screen.getByTestId('prompt-save'));
  expect(screen.getByTestId('prompt-list')).toHaveTextContent('我的问答提示');
  expect(promptLibrary.get('chat')[0]?.content).toBe('先结论后证据');

  const firstItem = screen.getAllByTestId('prompt-item')[0]!;
  await userEvent.click(within(firstItem).getByRole('button', { name: '编辑' }));
  await userEvent.clear(screen.getByTestId('prompt-name'));
  await userEvent.type(screen.getByTestId('prompt-name'), '改名后的提示');
  await userEvent.click(screen.getByTestId('prompt-save'));
  expect(screen.getByTestId('prompt-list')).toHaveTextContent('改名后的提示');

  const importFile = new File(['# 导入提示\n只输出要点'], '导入.md', { type: 'text/markdown' });
  fireEvent.change(screen.getByTestId('prompt-import'), { target: { files: [importFile] } });
  await waitFor(() => expect(screen.getByTestId('prompt-list')).toHaveTextContent('导入提示'));
  expect(promptLibrary.get('chat').some((item) => item.source === 'import')).toBe(true);

  const importedItem = screen.getAllByTestId('prompt-item')[0]!;
  await userEvent.click(within(importedItem).getByRole('button', { name: '删除' }));
  expect(screen.getByTestId('prompt-list')).toHaveTextContent('导入提示');
  await userEvent.click(screen.getByTestId('prompt-delete-confirm'));
  expect(screen.getByTestId('prompt-list')).not.toHaveTextContent('导入提示');

  await userEvent.click(screen.getByTestId('prompts-tab-memories'));
  await userEvent.click(screen.getByTestId('memory-add'));
  expect(screen.getByRole('alert')).toHaveTextContent('回忆内容不能为空');
  await userEvent.type(screen.getByTestId('memory-input'), '回答尽量保持三段以内');
  await userEvent.click(screen.getByTestId('memory-add'));
  expect(screen.getByTestId('memory-list')).toHaveTextContent('回答尽量保持三段以内');
  expect(memoryStore.get('chat')).toHaveLength(1);

  const memoryItem = screen.getAllByTestId('memory-item')[0]!;
  await userEvent.click(within(memoryItem).getByRole('button', { name: '删除' }));
  expect(memoryStore.get('chat')).toHaveLength(1);
  await userEvent.click(screen.getByTestId('memory-delete-confirm'));
  expect(memoryStore.get('chat')).toEqual([]);
});

test('PromptsPanel 导入提示词失败时展示错误提示', async () => {
  vi.spyOn(promptLibrary, 'importMarkdown').mockImplementation(() => {
    throw new Error('文件格式错误');
  });
  render(<PromptsPanel />);
  const file = new File(['bad markdown'], 'bad.md', { type: 'text/markdown' });
  fireEvent.change(screen.getByTestId('prompt-import'), { target: { files: [file] } });
  expect(await screen.findByRole('alert')).toHaveTextContent('文件格式错误');
});

test('SkillsPanel 内置只读技能、手工添加、编辑、导入 .md 与删除技能', async () => {
  render(<SkillsPanel />);
  expect(screen.getByTestId('skill-list')).toHaveTextContent('头脑风暴');
  expect(screen.getByTestId('skill-list')).toHaveTextContent('· 内置');
  expect(screen.queryByText(/还没有技能/)).not.toBeInTheDocument();
  expect(screen.getAllByText('只读')).toHaveLength(3);
  expect(screen.getByTestId('skill-list')).toHaveTextContent('摘要提炼');
  expect(screen.queryByTestId('skill-delete')).not.toBeInTheDocument();
  expect(screen.queryByTestId('skill-name')).not.toBeInTheDocument();
  const toggle = screen.getByTestId('skills-toggle-builtin');
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await userEvent.click(toggle);
  expect(screen.getAllByText('只读')).toHaveLength(7);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await userEvent.click(toggle);
  expect(screen.getAllByText('只读')).toHaveLength(3);
  await userEvent.click(screen.getByTestId('skill-new'));
  await userEvent.click(screen.getByTestId('skill-save'));
  expect(screen.getByRole('alert')).toHaveTextContent('Skill name and content cannot be empty');

  await userEvent.type(screen.getByTestId('skill-name'), '引用规范');
  await userEvent.type(screen.getByTestId('skill-description'), '统一引用格式');
  await userEvent.type(screen.getByTestId('skill-content'), '每个结论后标 [n]');
  await userEvent.click(screen.getByTestId('skill-save'));
  expect(screen.getByTestId('skill-list')).toHaveTextContent('引用规范');
  expect(skillLibrary.list()[0]).toMatchObject({ name: '引用规范', source: 'manual' });

  const firstItem = screen.getAllByTestId('skill-item')[0]!;
  await userEvent.click(within(firstItem).getByRole('button', { name: '编辑' }));
  await userEvent.clear(screen.getByTestId('skill-name'));
  await userEvent.type(screen.getByTestId('skill-name'), '引用规范 v2');
  await userEvent.click(screen.getByTestId('skill-save'));
  expect(screen.getByTestId('skill-list')).toHaveTextContent('引用规范 v2');

  const file = new File(['---\nname: 术语表\n---\n统一译名'], '术语.md', { type: 'text/markdown' });
  fireEvent.change(screen.getByTestId('skill-import'), { target: { files: [file] } });
  await waitFor(() => expect(screen.getByTestId('skill-list')).toHaveTextContent('术语表'));
  expect(skillLibrary.list()).toHaveLength(9);

  await userEvent.click(screen.getAllByTestId('skill-delete')[0]!);
  expect(skillLibrary.list()).toHaveLength(9);
  await userEvent.click(screen.getByTestId('skill-delete-confirm'));
  expect(skillLibrary.list()).toHaveLength(8);
  expect(screen.getByTestId('skill-list')).toHaveTextContent('头脑风暴');
  await userEvent.click(screen.getByTestId('skill-new'));
  expect(screen.getByTestId('skill-name')).toHaveValue('');
});

test('设置窗口可通过导航切换通用、提示词与技能页，并透传清空对话', async () => {
  const onClearChats = vi.fn();
  render(<SettingsButton onClearChats={onClearChats} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('prompts');
  expect(screen.getByTestId('settings-panel-prompts')).toBeInTheDocument();
  await openSettingsDetail('skills');
  expect(screen.getByTestId('settings-panel-skills')).toBeInTheDocument();
  await openSettingsDetail('language');
  expect(screen.getByTestId('settings-panel-language')).toBeInTheDocument();
  await openSettingsDetail('diagnostics');
  await userEvent.click(screen.getByTestId('general-clear-chats'));
  await userEvent.click(screen.getByTestId('general-clear-chats'));
  expect(onClearChats).toHaveBeenCalledTimes(1);

  await userEvent.type(screen.getByLabelText('搜索设置'), '技能');
  expect(screen.getByTestId('settings-search-result-skills')).toBeInTheDocument();
  expect(profileStore.get().name).toBe('');
});
