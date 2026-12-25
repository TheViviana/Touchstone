import type { AskMessage, AskService, ChatSessionStore } from '@services';
import { createChatSessionStore, saveModelRouting, saveSelectedChatModel } from '@services';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { ChatView } from './ChatView';

const clock = { now: () => '2026-12-23T08:00:00.000Z' };
let idSeq = 0;
const ids = { next: (prefix: string) => `${prefix}-${(idSeq += 1)}` };

function message(): AskMessage {
  return {
    question: '备份怎么做',
    answer: '每周做一次全量备份。',
    traceId: 'trace-1',
    askedAt: clock.now(),
    citations: [],
  };
}

function setup(stream: AskService['stream']) {
  const sessions: ChatSessionStore = createChatSessionStore({ clock, ids });
  render(
    <ChatView
      ask={{ ask: vi.fn(async () => message()), stream, feedback: vi.fn(async () => {}) }}
      sessions={sessions}
      onOpenNote={() => undefined}
    />,
  );
}

async function ask(question = '备份怎么做') {
  await userEvent.type(screen.getByLabelText('向知识库提问'), question);
  await userEvent.click(screen.getByTestId('chat-send'));
}

afterEach(() => {
  window.localStorage.clear();
  // 路由与页内选择都写在 localStorage 里，用例之间必须还原。
  saveModelRouting({ chat: '' });
  saveSelectedChatModel('');
});

test('对话模型路由优先于对话页临时选择', async () => {
  const impl: AskService['stream'] = async () => message();
  const stream = vi.fn(impl);
  saveSelectedChatModel('page-model');
  saveModelRouting({ chat: 'route-chat' });

  setup(stream);
  await ask();

  await waitFor(() => expect(stream).toHaveBeenCalled());
  expect(stream.mock.calls[0]?.[1]).toMatchObject({ model: 'route-chat' });
});
