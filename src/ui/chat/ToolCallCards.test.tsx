import type { AgentToolEvent, AskMessage, AskService, ChatSessionStore } from '@services';
import { createChatSessionStore } from '@services';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { createTestServices } from '../../test/services';
import { renderWithServices } from '../../test/render';
import { ChatView } from './ChatView';
import { ToolCallCards } from './ToolCallCards';

const services = createTestServices();
const render = renderWithServices;

function event(overrides: Partial<AgentToolEvent> = {}): AgentToolEvent {
  return {
    id: 'call-1',
    name: 'search_notes',
    argsSummary: 'query=自由',
    status: 'done',
    result: '检索命中 1 条',
    ...overrides,
  };
}

test('工具卡为空时不渲染', () => {
  const { container } = render(<ToolCallCards events={[]} />, services);
  expect(container.querySelector('[data-testid="tool-call-list"]')).toBeNull();
});

test('工具卡展示工具名、参数摘要、结果与错误，待确认草稿可点击确认', () => {
  const onConfirm = vi.fn();
  render(
    <ToolCallCards
      events={[
        event(),
        event({ id: 'call-2', name: 'read_passage', status: 'error', error: '未找到笔记' }),
        event({
          id: 'call-3',
          name: 'propose_note',
          status: 'awaiting-confirm',
          argsSummary: '标题=草稿',
          result: '等待用户确认',
          draft: { callId: 'call-3', title: '草稿', markdown: '# 正文' },
        }),
        event({ id: 'call-4', name: 'custom_tool', status: 'running', argsSummary: '' }),
      ]}
      onConfirmDraft={onConfirm}
      confirmingId="call-3"
    />,
    services,
  );
  const cards = screen.getAllByTestId('tool-call');
  expect(cards).toHaveLength(4);
  expect(cards[0]).toHaveTextContent('检索笔记');
  expect(cards[0]).toHaveTextContent('query=自由');
  expect(cards[0]).toHaveTextContent('检索命中 1 条');
  expect(cards[1]).toHaveTextContent('未找到笔记');
  expect(cards[2]).toHaveTextContent('提出草稿');
  expect(cards[2]).toHaveTextContent('等待用户确认');
  expect(cards[3]).toHaveTextContent('custom_tool');
  expect(cards[3]).toHaveTextContent('执行中…');
  const confirm = screen.getByTestId('tool-confirm-draft');
  expect(confirm).toBeDisabled();
  expect(confirm).toHaveTextContent('写入中…');
});

test('点击确认写入草稿时回调携带草稿内容', () => {
  const onConfirm = vi.fn();
  render(
    <ToolCallCards
      events={[
        event({
          id: 'call-p',
          name: 'propose_note',
          status: 'awaiting-confirm',
          draft: { callId: 'call-p', title: '标题', markdown: '正文' },
        }),
      ]}
      onConfirmDraft={onConfirm}
    />,
    services,
  );
  fireEvent.click(screen.getByTestId('tool-confirm-draft'));
  expect(onConfirm).toHaveBeenCalledWith({ callId: 'call-p', title: '标题', markdown: '正文' });
});

function answer(): AskMessage {
  return {
    question: '写草稿',
    answer: '已提出草稿，请确认。',
    askedAt: '2026-12-26T00:00:00.000Z',
    citations: [],
  };
}

function setup(ask: AskService) {
  const sessions: ChatSessionStore = createChatSessionStore({
    clock: { now: () => '2026-12-26T00:00:00.000Z' },
    ids: { next: (prefix) => `${prefix}-1` },
  });
  const onNotice = vi.fn();
  render(
    <ChatView ask={ask} sessions={sessions} onOpenNote={vi.fn()} onNotice={onNotice} />,
    services,
  );
  return { sessions, onNotice };
}

async function send(question: string) {
  await userEvent.type(screen.getByLabelText('向知识库提问'), question);
  await userEvent.click(screen.getByTestId('chat-send'));
}

test('ChatView：工具事件实时进入卡片，确认后写入待审核区并提示', async () => {
  const confirmDraft = vi.fn(async () => ({ ok: true, noteId: 'draft-1', title: '草稿' }));
  const ask: AskService = {
    ask: vi.fn(async () => answer()),
    stream: async (_question, handlers) => {
      handlers?.onToolEvent?.(
        event({ id: 's1', argsSummary: 'query=自由', status: 'running', result: undefined }),
      );
      handlers?.onToolEvent?.(event({ id: 's1' }));
      handlers?.onToolEvent?.(
        event({
          id: 'p1',
          name: 'propose_note',
          status: 'awaiting-confirm',
          argsSummary: '标题=草稿',
          result: '等待用户确认',
          draft: { callId: 'p1', title: '草稿', markdown: '# 正文' },
        }),
      );
      handlers?.onDelta?.('已提出草稿，请确认。');
      return answer();
    },
    feedback: async () => undefined,
    confirmDraft,
  };
  const { onNotice } = setup(ask);
  await send('写草稿');
  expect(await screen.findByText('已提出草稿，请确认。')).toBeInTheDocument();
  expect(screen.getAllByTestId('tool-call')).toHaveLength(2);
  expect(screen.getAllByTestId('tool-call-args')[0]).toHaveTextContent('query=自由');
  expect(screen.getAllByTestId('tool-call-args')[1]).toHaveTextContent('标题=草稿');
  await userEvent.click(screen.getByTestId('tool-confirm-draft'));
  await waitFor(() => expect(confirmDraft).toHaveBeenCalledTimes(1));
  expect(confirmDraft).toHaveBeenCalledWith({ callId: 'p1', title: '草稿', markdown: '# 正文' });
  await waitFor(() =>
    expect(screen.getByTestId('tool-call-list')).toHaveTextContent('已写入审核台'),
  );
  expect(onNotice).toHaveBeenCalledWith('草稿已写入审核台，请在待审核区查看');
});

test('ChatView：确认写入失败或异常时保留草稿卡并给出提示', async () => {
  let mode: 'fail' | 'throw' = 'fail';
  const ask: AskService = {
    ask: vi.fn(async () => answer()),
    stream: async (_question, handlers) => {
      handlers?.onToolEvent?.(
        event({
          id: 'p1',
          name: 'propose_note',
          status: 'awaiting-confirm',
          draft: { callId: 'p1', title: '草稿', markdown: '# 正文' },
        }),
      );
      return answer();
    },
    feedback: async () => undefined,
    confirmDraft: vi.fn(async () => {
      if (mode === 'throw') throw new Error('网络断开');
      return { ok: false, error: '磁盘已满' };
    }),
  };
  const { onNotice } = setup(ask);
  await send('写草稿');
  await screen.findByText('已提出草稿，请确认。');
  await userEvent.click(screen.getByTestId('tool-confirm-draft'));
  await waitFor(() =>
    expect(screen.getByTestId('tool-call-error')).toHaveTextContent('写入草稿失败'),
  );
  expect(screen.getByTestId('tool-call-error')).not.toHaveTextContent('磁盘已满');
  expect(onNotice).toHaveBeenLastCalledWith('写入草稿失败');
  mode = 'throw';
  await userEvent.click(screen.getByTestId('tool-confirm-draft'));
  await waitFor(() =>
    expect(screen.getByTestId('tool-call-error')).toHaveTextContent('写入草稿失败'),
  );
  expect(screen.getByTestId('tool-call-error')).not.toHaveTextContent('网络断开');
  expect(onNotice).toHaveBeenLastCalledWith('写入草稿失败');
});
