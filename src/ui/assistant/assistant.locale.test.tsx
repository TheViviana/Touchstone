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
import { AssistantContextBar } from './AssistantContextBar';
import { buildExtraPrompt } from './assistant-context';
import { WelcomeHeading } from './WelcomeHeading';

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

test('buildExtraPrompt 在英文下拼接英文内置提示词与技能正文，用户技能原样', () => {
  const services = createLocalizedServices();
  const zh = buildExtraPrompt(
    services.assistant,
    'editor',
    'builtin-editor-polish',
    'builtin-skill-summarize',
    'zh-Hans',
  );
  expect(zh).toContain('修正错别字、标点与语病');
  expect(zh).toContain('技能「摘要提炼」：');
  expect(zh).toContain('# 要点提炼');

  const en = buildExtraPrompt(
    services.assistant,
    'editor',
    'builtin-editor-polish',
    'builtin-skill-summarize',
    'en',
  );
  expect(en).toContain('Fix typos, punctuation, and grammatical errors');
  expect(en).toContain('Skill "Summarize":');
  expect(en).toContain('# Key Point Summary');

  const custom = services.assistant.skillLibrary.save({
    name: '引用规范',
    content: '每个结论后标 [n]',
  });
  const enCustom = buildExtraPrompt(services.assistant, 'editor', null, custom.id, 'en');
  expect(enCustom).toContain('Skill "引用规范":');
  expect(enCustom).toContain('每个结论后标 [n]');
});

test('WelcomeHeading 默认问候随当前 locale，自定义问候原样不翻译', () => {
  const services = createLocalizedServices();
  renderWithServices(<WelcomeHeading />, services);
  expect(screen.getByTestId('welcome-greeting')).toHaveTextContent('你好，今天想整理什么？');

  act(() => services.locale.set('en'));
  expect(screen.getByTestId('welcome-greeting')).toHaveTextContent(
    'Hello, what would you like to organize today?',
  );

  act(() => services.locale.set('zh-Hant'));
  expect(screen.getByTestId('welcome-greeting')).toHaveTextContent('你好，今天想整理什麼？');

  act(() => {
    services.assistant.profileStore.save({ name: 'Ada', greeting: 'Hi {{name}}' });
  });
  act(() => services.locale.set('en'));
  expect(screen.getByTestId('welcome-greeting')).toHaveTextContent('Hi Ada');
  act(() => services.locale.set('zh-Hans'));
  expect(screen.getByTestId('welcome-greeting')).toHaveTextContent('Hi Ada');
});

test('AssistantContextBar 切换语言后内置提示词与技能显示对应语言，选中 id 保持', () => {
  const services = createLocalizedServices();
  services.assistant.promptLibrary.save('chat', { name: '我的问答约束', content: '先结论' });
  renderWithServices(
    <AssistantContextBar
      scope="chat"
      promptId="builtin-chat-cite"
      skillId="builtin-skill-summarize"
      onPrompt={() => undefined}
      onSkill={() => undefined}
    />,
    services,
  );
  const promptSelect = screen.getByTestId('assistant-prompt-select');
  const skillSelect = screen.getByTestId('assistant-skill-select');
  expect(promptSelect).toHaveValue('builtin-chat-cite');
  expect(promptSelect).toHaveTextContent('严谨引用');
  expect(promptSelect).toHaveTextContent('我的问答约束');
  expect(skillSelect).toHaveTextContent('摘要提炼');

  act(() => services.locale.set('en'));
  expect(promptSelect).toHaveValue('builtin-chat-cite');
  expect(promptSelect).toHaveTextContent('Strict Citation');
  expect(promptSelect).not.toHaveTextContent('严谨引用');
  expect(promptSelect).toHaveTextContent('我的问答约束');
  expect(skillSelect).toHaveValue('builtin-skill-summarize');
  expect(skillSelect).toHaveTextContent('Summarize');
  expect(skillSelect).not.toHaveTextContent('摘要提炼');

  act(() => services.locale.set('zh-Hans'));
  expect(promptSelect).toHaveTextContent('严谨引用');
  expect(skillSelect).toHaveTextContent('摘要提炼');
});
