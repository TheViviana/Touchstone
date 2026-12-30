import { createMemoryKeyValueStore } from '@adapters';
import {
  createAssistantStores,
  createChatPreferences,
  createLocaleStore,
  createModelRouting,
} from '@services';
import { act, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { renderWithServices } from '../../test/render';
import type { AppServices } from '../shell/services-context';
import { PromptVariablesCard } from './PromptVariablesCard';
import { PromptsPanel } from './PromptsPanel';
import { SkillsPanel } from './SkillsPanel';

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

afterEach(() => {
  delete document.documentElement.dataset.locale;
  document.documentElement.lang = '';
});

test('SkillsPanel 切换语言后内置技能显示英文/繁体，用户技能原样', () => {
  const services = createLocalizedServices();
  services.assistant.skillLibrary.save({ name: '我的技能', content: '自定义正文' });
  renderWithServices(<SkillsPanel />, services);
  expect(screen.getByTestId('skill-list')).toHaveTextContent('头脑风暴');
  expect(screen.getByTestId('skill-list')).toHaveTextContent('我的技能');
  expect(screen.getByTestId('skill-list')).toHaveTextContent('· 内置');

  act(() => services.locale.set('en'));
  const list = screen.getByTestId('skill-list');
  expect(list).toHaveTextContent('Brainstorming');
  expect(list).toHaveTextContent('Summarize');
  expect(list).toHaveTextContent('· Built-in');
  expect(list).toHaveTextContent('我的技能');
  expect(list).not.toHaveTextContent('头脑风暴');

  act(() => services.locale.set('zh-Hant'));
  expect(list).toHaveTextContent('腦力激盪');
  expect(list).toHaveTextContent('摘要提煉');
  expect(list).toHaveTextContent('我的技能');

  act(() => services.locale.set('zh-Hans'));
  expect(list).toHaveTextContent('头脑风暴');
  expect(list).not.toHaveTextContent('Brainstorming');
});

test('PromptsPanel 切换语言后内置提示词显示对应语言，用户提示词原样', () => {
  const services = createLocalizedServices();
  services.assistant.promptLibrary.save('editor', {
    name: '我的润色提示',
    description: '自定义说明',
    content: '只输出正文',
  });
  renderWithServices(<PromptsPanel />, services);
  expect(screen.getByTestId('prompt-list')).toHaveTextContent('校对润色');
  expect(screen.getByTestId('prompt-list')).toHaveTextContent('我的润色提示');

  act(() => services.locale.set('en'));
  const list = screen.getByTestId('prompt-list');
  expect(list).toHaveTextContent('Proofread & Polish');
  expect(list).toHaveTextContent('Concise Rewrite');
  expect(list).toHaveTextContent('Fix typos and grammar');
  expect(list).toHaveTextContent('我的润色提示');
  expect(list).toHaveTextContent('自定义说明');
  expect(list).not.toHaveTextContent('校对润色');

  act(() => services.locale.set('zh-Hant'));
  expect(list).toHaveTextContent('校對潤色');
  expect(list).toHaveTextContent('修正錯別字與語病');
  expect(list).toHaveTextContent('我的润色提示');
});

test('PromptsPanel 的英文问答范围与变量说明随语言切换', () => {
  const services = createLocalizedServices();
  renderWithServices(<PromptsPanel />, services);
  const variables = screen.getByTestId('prompt-variable-list');
  expect(variables).toHaveTextContent('设置「通用与个性化」里填写的您的名字');

  act(() => services.locale.set('en'));
  expect(screen.getByTestId('prompts-scope-chat')).toHaveTextContent(
    'Ask the knowledge base with citations',
  );
  expect(variables).toHaveTextContent('The name you entered in General & Personalization');
  expect(variables).toHaveTextContent('Current workspace path or name');

  act(() => services.locale.set('zh-Hans'));
  expect(variables).toHaveTextContent('设置「通用与个性化」里填写的您的名字');
  expect(variables).not.toHaveTextContent('The name you entered in General & Personalization');
});

test('PromptVariablesCard 变量说明随 locale 切换，英文与繁体对应', () => {
  const services = createLocalizedServices();
  renderWithServices(<PromptVariablesCard />, services);
  const list = screen.getByTestId('prompt-variable-list');
  expect(list).toHaveTextContent('{{user_name}}');
  expect(list).toHaveTextContent('设置「通用与个性化」里填写的您的名字');
  expect(list).toHaveTextContent('当前打开的笔记标题（无笔记时为空）');

  act(() => services.locale.set('en'));
  expect(list).toHaveTextContent('The name you entered in General & Personalization');
  expect(list).toHaveTextContent('Title of the currently open note (empty when no note is open)');

  act(() => services.locale.set('zh-Hant'));
  expect(list).toHaveTextContent('設定「通用與個人化」裡填寫的您的名字');
});
