import { createMemoryNoteRepository } from '@adapters';
import type { Note } from '@kernel';
import type { AskCitation, AskMessage } from '@services';
import { createWorkspaceStore } from '@services';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { App } from '../App';
import { AskPanel } from './AskPanel';
import { CitationCard } from './CitationCard';

vi.mock('../editor/MarkdownEditor', () => ({
  default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea
      aria-label="Markdown 正文"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

const clock = { now: () => '2026-12-23T08:00:00.000Z' };
const ids = { next: (prefix: string) => `${prefix}-1` };

function citation(overrides: Partial<AskCitation> = {}): AskCitation {
  return {
    doc: '金石/备份/备份策略.md',
    chunkId: 'c1',
    text: '每周全量备份',
    section: '## 频率',
    rrScore: 0.82,
    noteId: 'note-a',
    noteTitle: '备份策略',
    historical: false,
    stale: false,
    snippet: { start: 0, end: 6 },
    ...overrides,
  };
}

function message(overrides: Partial<AskMessage> = {}): AskMessage {
  return {
    question: '备份怎么做',
    answer: '每周做一次全量备份。',
    traceId: 'trace-1',
    askedAt: clock.now(),
    citations: [citation()],
    ...overrides,
  };
}

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-a',
    title: '备份策略',
    status: 'published',
    verdict: 'supported',
    tags: ['备份'],
    source: { kind: 'manual', path: '', sha256: '', importedAt: clock.now() },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: 'kb-abc',
      publishedTitle: '金石/备份/备份策略.md',
      publishedAt: clock.now(),
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '每周全量备份，增量每日。',
    ...overrides,
  };
}

test('T3 历史文档只显示说明，不渲染「打开笔记」按钮', () => {
  render(
    <CitationCard citation={citation({ historical: true, noteId: null })} onOpen={() => {}} />,
  );

  expect(screen.getByText('历史文档，无对应笔记')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '打开笔记' })).toBeNull();
});

test('T2 笔记已改版本时显示版本提示，缺失字段显示破折号', async () => {
  const onOpen = vi.fn();
  render(
    <CitationCard
      citation={citation({
        stale: true,
        section: undefined,
        rrScore: undefined,
        chunkId: undefined,
      })}
      onOpen={onOpen}
    />,
  );

  expect(screen.getByText('笔记已更新，引用可能已过期')).toBeInTheDocument();
  expect(screen.getByText(/相关度 —/)).toBeInTheDocument();
  expect(screen.getByText(/章节 —/)).toBeInTheDocument();
  expect(screen.getByText(/块 —/)).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '打开笔记' }));
  expect(onOpen).toHaveBeenCalledWith('note-a');
});

test('T1 片段定位失败时展示原文摘录并保留打开笔记', () => {
  render(
    <CitationCard
      citation={citation({ snippet: null, text: '正文里没有的片段' })}
      onOpen={() => {}}
    />,
  );

  expect(screen.getByText('正文里没有的片段')).toBeInTheDocument();
  expect(screen.getByText('片段未在正文中定位，已展示原始摘录')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '打开笔记' })).toBeInTheDocument();
});

test('片段定位成功时给出已定位提示', () => {
  render(<CitationCard citation={citation()} onOpen={() => {}} />);
  expect(screen.getByText('片段已在正文中定位')).toBeInTheDocument();
});

test('提问后展示答案与引用，点击引用打开笔记', async () => {
  const ask = vi.fn(async () => message());
  const onOpenNote = vi.fn();
  render(<AskPanel ask={ask} onOpenNote={onOpenNote} />);

  await userEvent.type(screen.getByLabelText('向知识库提问'), '备份怎么做');
  await userEvent.click(screen.getByRole('button', { name: '提问' }));

  expect(await screen.findByText('每周做一次全量备份。')).toBeInTheDocument();
  expect(ask).toHaveBeenCalledWith('备份怎么做', expect.any(Function));

  await userEvent.click(screen.getByRole('button', { name: '打开笔记' }));
  expect(onOpenNote).toHaveBeenCalledWith('note-a');
});

test('空问题不发起请求', async () => {
  const ask = vi.fn(async () => message());
  render(<AskPanel ask={ask} onOpenNote={() => {}} />);

  await userEvent.click(screen.getByRole('button', { name: '提问' }));
  expect(ask).not.toHaveBeenCalled();
});

test('提问失败时显示可操作错误，不静默', async () => {
  const ask = vi.fn(async () => {
    throw new Error('无法连接 RAG：http://127.0.0.1:8010');
  });
  render(<AskPanel ask={ask} onOpenNote={() => {}} />);

  await userEvent.type(screen.getByLabelText('向知识库提问'), '备份怎么做');
  await userEvent.click(screen.getByRole('button', { name: '提问' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('无法连接 RAG');
});

test('有 trace_id 时反馈按钮可用，没有时禁用', async () => {
  const onFeedback = vi.fn(async () => {});
  const ask = vi.fn(async () => message());
  const { unmount } = render(<AskPanel ask={ask} onOpenNote={() => {}} onFeedback={onFeedback} />);

  await userEvent.type(screen.getByLabelText('向知识库提问'), '备份怎么做');
  await userEvent.click(screen.getByRole('button', { name: '提问' }));
  await screen.findByText('每周做一次全量备份。');

  await userEvent.click(screen.getByRole('button', { name: '有帮助' }));
  expect(onFeedback).toHaveBeenCalledWith({ traceId: 'trace-1', vote: 'up' });
  expect(screen.getByRole('button', { name: '有帮助' })).toHaveAttribute('aria-pressed', 'true');

  unmount();
  render(
    <AskPanel
      ask={async () => message({ traceId: undefined })}
      onOpenNote={() => {}}
      onFeedback={onFeedback}
    />,
  );
  await userEvent.type(screen.getByLabelText('向知识库提问'), '备份怎么做');
  await userEvent.click(screen.getByRole('button', { name: '提问' }));
  await screen.findByText('每周做一次全量备份。');
  expect(screen.getByRole('button', { name: '有帮助' })).toBeDisabled();
});

test('反馈提交失败时给出提示', async () => {
  const onFeedback = vi.fn(async () => {
    throw new Error('反馈未能送达');
  });
  render(<AskPanel ask={async () => message()} onOpenNote={() => {}} onFeedback={onFeedback} />);

  await userEvent.type(screen.getByLabelText('向知识库提问'), '备份怎么做');
  await userEvent.click(screen.getByRole('button', { name: '提问' }));
  await screen.findByText('每周做一次全量备份。');
  await userEvent.click(screen.getByRole('button', { name: '有帮助' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('反馈未能送达');
});

test('问答逐段展示：生成中显示增量文本，完成后换成完整答案与引用', async () => {
  let release: (value: AskMessage) => void = () => {};
  const ask = vi.fn((_question: string, onDelta?: (text: string) => void) => {
    onDelta?.('每周');
    onDelta?.('全量备份。');
    return new Promise<AskMessage>((resolve) => {
      release = resolve;
    });
  });
  render(<AskPanel ask={ask} onOpenNote={() => {}} />);

  await userEvent.type(screen.getByLabelText('向知识库提问'), '备份怎么做');
  await userEvent.click(screen.getByRole('button', { name: '提问' }));

  await waitFor(() =>
    expect(screen.getByTestId('ask-streaming')).toHaveTextContent('每周全量备份。'),
  );

  release(message());
  expect(await screen.findByText('每周做一次全量备份。')).toBeInTheDocument();
  expect(screen.queryByTestId('ask-streaming')).toBeNull();
});

test('App 注入问答服务后点引用能打开笔记', async () => {
  const repository = createMemoryNoteRepository([note()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  const ask = vi.fn(async () => message());

  render(
    <App
      store={store}
      ask={{
        ask,
        stream: async (_question, handlers) => {
          handlers?.onDelta?.(message().answer);
          return message();
        },
        feedback: async () => {},
      }}
    />,
  );

  await userEvent.type(screen.getByLabelText('向知识库提问'), '备份怎么做');
  await userEvent.click(screen.getByRole('button', { name: '提问' }));
  await screen.findByText('每周做一次全量备份。');

  await userEvent.click(screen.getByRole('button', { name: '打开笔记' }));

  await waitFor(() => expect(screen.getByLabelText('笔记标题')).toHaveValue('备份策略'));
  expect(screen.getByText('已打开引用笔记')).toBeInTheDocument();
});
