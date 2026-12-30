import { createMemoryKeyValueStore } from '@adapters';
import {
  createAssistantStores,
  createChatPreferences,
  createLocaleStore,
  createModelRouting,
} from '@services';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import type { AppServices } from '../shell/services-context';
import { ChatHeaderMenu } from './ChatHeaderMenu';
import { Composer } from './Composer';
import { SkillPicker } from './SkillPicker';

function createLocalizedServices(): AppServices {
  const backend = createMemoryKeyValueStore();
  const locale = createLocaleStore(backend);
  return {
    assistant: createAssistantStores(backend, { locale: () => locale.get() }),
    chatPreferences: createChatPreferences(backend),
    modelRouting: createModelRouting(backend),
    locale,
  };
}

function HeaderHarness() {
  const [promptId, setPromptId] = useState<string | null>(null);
  return (
    <>
      <div data-testid="selected-prompt">{promptId ?? 'none'}</div>
      <ChatHeaderMenu promptId={promptId} onPrompt={setPromptId} />
    </>
  );
}

function SkillHarness() {
  const [skillIds, setSkillIds] = useState<string[]>([]);
  return (
    <>
      <div data-testid="selected-skill">{skillIds.join(',') || 'none'}</div>
      <SkillPicker value={skillIds} onChange={setSkillIds} />
    </>
  );
}

afterEach(() => {
  delete document.documentElement.dataset.locale;
  document.documentElement.lang = '';
});

test('SkillPicker 切换语言后内置技能名称/描述随语言，已选 id 保持，用户技能原样', async () => {
  const services = createLocalizedServices();
  services.assistant.skillLibrary.save({ name: '我的技能', content: '自定义正文' });
  renderWithServices(<SkillHarness />, services);
  await userEvent.click(screen.getByTestId('chat-skill-trigger'));
  const menu = screen.getByTestId('chat-skill-menu');
  expect(menu).toHaveTextContent('头脑风暴');
  expect(menu).toHaveTextContent('摘要提炼');
  expect(menu).toHaveTextContent('内置');
  expect(menu).toHaveTextContent('我的技能');

  await userEvent.click(screen.getByRole('option', { name: /摘要提炼/ }));
  expect(screen.getByTestId('selected-skill')).toHaveTextContent('builtin-skill-summarize');

  await userEvent.click(screen.getByTestId('chat-skill-trigger'));
  act(() => services.locale.set('en'));
  expect(screen.getByTestId('selected-skill')).toHaveTextContent('builtin-skill-summarize');
  expect(screen.getByTestId('chat-skill-trigger')).toHaveAttribute(
    'aria-label',
    'Select skills: Summarize selected',
  );
  const enMenu = screen.getByTestId('chat-skill-menu');
  expect(enMenu).toHaveTextContent('Brainstorming');
  expect(enMenu).toHaveTextContent('Summarize');
  expect(enMenu).toHaveTextContent('Built-in');
  expect(enMenu).toHaveTextContent('我的技能');
  expect(enMenu).not.toHaveTextContent('头脑风暴');
  expect(enMenu).not.toHaveTextContent('摘要提炼');
  expect(screen.getByRole('option', { name: /Summarize/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  act(() => services.locale.set('zh-Hant'));
  expect(screen.getByTestId('chat-skill-menu')).toHaveTextContent('腦力激盪');
  expect(screen.getByTestId('chat-skill-menu')).toHaveTextContent('我的技能');
});

test('ChatHeaderMenu 切换语言后内置提示词为英文，选中 id 保持，用户提示词原样', async () => {
  const services = createLocalizedServices();
  services.assistant.promptLibrary.save('chat', { name: '我的问答约束', content: '先结论' });
  renderWithServices(<HeaderHarness />, services);
  await userEvent.click(screen.getByTestId('chat-header-more'));
  expect(screen.getByRole('option', { name: '严谨引用' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('option', { name: '严谨引用' }));
  expect(screen.getByTestId('selected-prompt')).toHaveTextContent('builtin-chat-cite');

  act(() => services.locale.set('en'));
  await userEvent.click(screen.getByTestId('chat-header-more'));
  expect(screen.getByRole('option', { name: 'Strict Citation' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(screen.getByRole('option', { name: 'Key Points' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: '我的问答约束' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: '严谨引用' })).not.toBeInTheDocument();
  expect(screen.getByTestId('selected-prompt')).toHaveTextContent('builtin-chat-cite');
});

test('Composer 的斜杠技能菜单切语言后按当前语言名称匹配与展示', async () => {
  const services = createLocalizedServices();
  renderWithServices(<Composer disabled={false} onSend={vi.fn()} skillIds={[]} />, services);
  const input = screen.getByLabelText('向知识库提问');
  await userEvent.type(input, '/');
  expect(screen.getByTestId('chat-slash-menu')).toHaveTextContent('/头脑风暴');
  expect(screen.getByTestId('chat-slash-menu')).toHaveTextContent('/摘要提炼');

  act(() => services.locale.set('en'));
  expect(screen.getByTestId('chat-slash-menu')).toHaveTextContent('/Brainstorming');
  expect(screen.getByTestId('chat-slash-menu')).toHaveTextContent('/Summarize');
  expect(screen.getByTestId('chat-slash-menu')).not.toHaveTextContent('/头脑风暴');

  await userEvent.type(input, 'sum');
  const options = screen.getAllByTestId('chat-slash-option');
  expect(options).toHaveLength(1);
  expect(options[0]).toHaveTextContent('/Summarize');
  expect(options[0]).toHaveTextContent('Compress long documents');
});
