import { createMemoryKeyValueStore } from '@adapters';
import { createChatSessionStore, createLocaleStore } from '@services';
import type { AskService, ChatSessionStore, SettingsService } from '@services';
import type { Locale } from '@kernel';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { ChatView } from './ChatView';
import { Composer } from './Composer';
import { ModelPicker } from './ModelPicker';
import { SessionList } from './SessionList';

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.locale;
  document.documentElement.lang = '';
});

function servicesFor(locale: Locale) {
  const store = createLocaleStore(createMemoryKeyValueStore());
  store.set(locale);
  return { ...createTestServices(), locale: store };
}

function askService(): AskService {
  return {
    ask: vi.fn(async () => ({
      question: 'q',
      answer: 'a',
      askedAt: '2026-12-30T00:00:00.000Z',
      citations: [],
    })),
    stream: vi.fn(async () => ({
      question: 'q',
      answer: 'a',
      askedAt: '2026-12-30T00:00:00.000Z',
      citations: [],
    })),
    feedback: vi.fn(async () => undefined),
  };
}

function modelSettings(models: string[]): SettingsService {
  return {
    loadConfig: vi.fn(async () => ({ llmUrl: '' })),
    saveConfig: vi.fn(async (values: unknown) => values),
    listLlmModels: vi.fn(async () => models),
  } as unknown as SettingsService;
}

test('英文：Composer 的占位、输入框标签与发送按钮为英文', async () => {
  const onSend = vi.fn();
  renderWithServices(
    <Composer disabled={false} onSend={onSend} skillIds={[]} />,
    servicesFor('en'),
  );

  const input = screen.getByLabelText('Ask the knowledge base');
  expect(input).toHaveAttribute(
    'data-placeholder',
    'Ask something… type / to invoke a skill, Enter to send, Shift+Enter for a new line',
  );
  const send = screen.getByTestId('chat-send');
  expect(send).toHaveAttribute('aria-label', 'Send');
  expect(send).toHaveAttribute('title', 'Send');

  await userEvent.type(input, 'How do backups work');
  await userEvent.click(send);
  expect(onSend).toHaveBeenCalledWith('How do backups work');
  expect(document.documentElement.dataset.locale).toBe('en');
  expect(document.documentElement.lang).toBe('en');
});

test('英文：SessionList 新建按钮、历史标签与空态为英文', () => {
  const onCreate = vi.fn();
  renderWithServices(
    <SessionList
      sessions={[]}
      activeId={null}
      onCreate={onCreate}
      onSelect={vi.fn()}
      onRemove={vi.fn()}
    />,
    servicesFor('en'),
  );

  expect(screen.getByLabelText('Chat history')).toBeInTheDocument();
  const create = screen.getByTestId('chat-new');
  expect(create).toHaveTextContent('New chat');
  expect(
    screen.getByText(
      'No chats yet. Ask your first question and one will be created automatically.',
    ),
  ).toBeInTheDocument();
  fireEvent.click(create);
  expect(onCreate).toHaveBeenCalledTimes(1);
});

test('英文：ModelPicker 触发器与无可用模型空态为英文', async () => {
  renderWithServices(
    <ModelPicker settings={modelSettings([])} value="" onChange={vi.fn()} />,
    servicesFor('en'),
  );

  const trigger = screen.getByTestId('chat-model-picker');
  expect(trigger).toHaveAttribute('aria-label', 'Chat model: Auto select');
  expect(trigger).toHaveTextContent('Auto model · RAG bridge');
  await userEvent.click(trigger);
  expect(
    await screen.findByText('No models found. Check the service URL and API Key in Settings.'),
  ).toBeInTheDocument();
  expect(screen.getByText('Select a model')).toBeInTheDocument();
});

test('新建会话默认标题随界面语言：英文为 New chat，简体仍为新对话', () => {
  const renderChat = (locale: Locale) => {
    const sessions: ChatSessionStore = createChatSessionStore({
      clock: { now: () => '2026-12-30T00:00:00.000Z' },
      ids: { next: (prefix) => `${prefix}-1` },
    });
    const view = renderWithServices(
      <ChatView ask={askService()} sessions={sessions} onOpenNote={vi.fn()} />,
      servicesFor(locale),
    );
    return { sessions, view };
  };

  for (const [locale, expected] of [
    ['en', 'New chat'],
    ['zh-Hans', '新对话'],
  ] as const) {
    const { sessions, view } = renderChat(locale);
    fireEvent.click(screen.getByTestId('chat-new'));
    expect(sessions.getSnapshot().sessions[0]?.title).toBe(expected);
    expect(screen.getByTestId('chat-session')).toHaveTextContent(expected);
    view.unmount();
  }
});
