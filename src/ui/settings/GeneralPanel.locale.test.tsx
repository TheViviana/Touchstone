import { createBrowserKeyValueStore } from '@adapters';
import {
  createAssistantStores,
  createChatPreferences,
  createLocaleStore,
  createModelRouting,
} from '@services';
import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';
import { renderWithServices } from '../../test/render';
import type { AppServices } from '../shell/services-context';
import { GeneralPanel } from './GeneralPanel';

function createLocalizedServices(): AppServices {
  const backend = createBrowserKeyValueStore();
  const locale = createLocaleStore(backend);
  return {
    assistant: createAssistantStores(backend, { locale: () => locale.get() }),
    chatPreferences: createChatPreferences(backend),
    modelRouting: createModelRouting(backend),
    locale,
  };
}

function renderPanel() {
  window.localStorage.clear();
  return renderWithServices(<GeneralPanel />, createLocalizedServices());
}

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
});

test('默认简体：三档按钮以本族文字显示，仅简体中文选中', () => {
  renderPanel();
  expect(screen.getByTestId('general-locale-group')).toHaveAttribute('aria-label', '界面语言');
  expect(screen.getByTestId('general-locale-zh-Hans')).toHaveTextContent('简体中文');
  expect(screen.getByTestId('general-locale-zh-Hant')).toHaveTextContent('繁體中文');
  expect(screen.getByTestId('general-locale-en')).toHaveTextContent('English');
  expect(screen.getByTestId('general-locale-zh-Hans')).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('general-locale-zh-Hant')).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByTestId('general-locale-en')).toHaveAttribute('aria-pressed', 'false');
  expect(document.documentElement.lang).toBe('zh-CN');
});

test('切换 English：语言卡与原有三张卡变英文并落盘，既有操作不变', async () => {
  renderPanel();
  await userEvent.click(screen.getByTestId('general-locale-en'));

  const panel = screen.getByTestId('settings-panel-general');
  expect(panel).toHaveTextContent('Interface language');
  expect(panel).toHaveTextContent('Your name and greeting');
  expect(panel).toHaveTextContent('Chat history');
  expect(panel).toHaveTextContent('Getting started guide');
  expect(window.localStorage.getItem('touchstone.locale')).toBe('en');
  expect(document.documentElement.lang).toBe('en');
  expect(screen.getByTestId('general-locale-en')).toHaveAttribute('aria-pressed', 'true');

  await userEvent.type(screen.getByTestId('general-profile-name'), 'Ada');
  await userEvent.click(screen.getByTestId('general-profile-save'));
  expect(screen.getByTestId('general-profile-save')).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('Saved.');

  await userEvent.click(screen.getByTestId('general-clear-chats'));
  expect(screen.getByTestId('general-clear-chats')).toHaveTextContent('Confirm clearing all chats');
});

test('切换繁體中文：显示繁体并更新 html lang', async () => {
  renderPanel();
  await userEvent.click(screen.getByTestId('general-locale-zh-Hant'));
  expect(screen.getByTestId('settings-panel-general')).toHaveTextContent('介面語言');
  expect(window.localStorage.getItem('touchstone.locale')).toBe('zh-Hant');
  expect(document.documentElement.lang).toBe('zh-TW');
  expect(screen.getByTestId('general-locale-zh-Hant')).toHaveAttribute('aria-pressed', 'true');
});

test('English：问候语 placeholder 与预览为英文，预览随输入更新', async () => {
  renderPanel();
  await userEvent.click(screen.getByTestId('general-locale-en'));
  const greeting = screen.getByTestId('general-greeting');
  expect(greeting).toHaveAttribute(
    'placeholder',
    'Hello, {{name}}, what would you like to organize today?',
  );
  expect(screen.getByTestId('general-greeting-preview')).toHaveTextContent(
    'Hello, what would you like to organize today?',
  );

  await userEvent.type(screen.getByTestId('general-profile-name'), 'Ada');
  expect(screen.getByTestId('general-greeting-preview')).toHaveTextContent(
    'Hello, Ada, what would you like to organize today?',
  );

  await userEvent.click(screen.getByTestId('general-locale-zh-Hant'));
  expect(greeting).toHaveAttribute('placeholder', '你好，{{name}}，今天想整理什麼？');
  expect(screen.getByTestId('general-greeting-preview')).toHaveTextContent(
    '你好，Ada，今天想整理什麼？',
  );

  await userEvent.click(screen.getByTestId('general-locale-zh-Hans'));
  expect(greeting).toHaveAttribute('placeholder', '你好，{{name}}，今天想整理什么？');
  expect(screen.getByTestId('general-greeting-preview')).toHaveTextContent(
    '你好，Ada，今天想整理什么？',
  );
});

test('保存空问候不强制中文，切语言后按当前 locale 展示默认模板', async () => {
  const { services } = renderPanel();
  await userEvent.click(screen.getByTestId('general-locale-en'));
  await userEvent.type(screen.getByTestId('general-profile-name'), 'Ada');
  await userEvent.click(screen.getByTestId('general-profile-save'));

  expect(services.assistant.profileStore.get()).toEqual({ name: 'Ada', greeting: '' });
  expect(JSON.parse(window.localStorage.getItem('touchstone.profile.v1') ?? '{}')).toEqual({
    name: 'Ada',
    greeting: '',
  });

  act(() => services.locale.set('zh-Hant'));
  expect(screen.getByTestId('general-greeting-preview')).toHaveTextContent(
    '你好，Ada，今天想整理什麼？',
  );
  act(() => services.locale.set('zh-Hans'));
  expect(screen.getByTestId('general-greeting-preview')).toHaveTextContent(
    '你好，Ada，今天想整理什么？',
  );
});

test('已保存的自定义问候不改写、不翻译，切语言原样展示', async () => {
  const { services } = renderPanel();
  await userEvent.type(screen.getByTestId('general-profile-name'), 'Ada');
  fireEvent.change(screen.getByTestId('general-greeting'), { target: { value: 'Hi {{name}}!' } });
  await userEvent.click(screen.getByTestId('general-profile-save'));
  expect(services.assistant.profileStore.get()).toEqual({ name: 'Ada', greeting: 'Hi {{name}}!' });

  await userEvent.click(screen.getByTestId('general-locale-en'));
  expect(screen.getByTestId('general-greeting')).toHaveValue('Hi {{name}}!');
  expect(screen.getByTestId('general-greeting-preview')).toHaveTextContent('Hi Ada!');

  await userEvent.click(screen.getByTestId('general-locale-zh-Hant'));
  expect(screen.getByTestId('general-greeting')).toHaveValue('Hi {{name}}!');
  expect(screen.getByTestId('general-greeting-preview')).toHaveTextContent('Hi Ada!');
  expect(services.assistant.profileStore.get().greeting).toBe('Hi {{name}}!');
});
