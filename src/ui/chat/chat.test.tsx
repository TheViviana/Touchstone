import { createMemoryNoteRepository } from '@adapters';
import type { Note } from '@kernel';
import type { AskCitation, AskMessage, AskService, ChatSessionStore } from '@services';
import { createChatSessionStore, createWorkspaceStore, noPublishedRecords } from '@services';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { createTestServices } from '../../test/services';
import { renderWithServices } from '../../test/render';
import { App } from '../App';
import { ChatView } from './ChatView';

const services = createTestServices();
const { memoryStore, promptLibrary, skillLibrary } = services.assistant;
const render = (ui: ReactElement) => renderWithServices(ui, services);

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
let idSeq = 0;
const ids = { next: (prefix: string) => `${prefix}-${(idSeq += 1)}` };

function citation(overrides: Partial<AskCitation> = {}): AskCitation {
  return {
    doc: '砚/备份/备份策略.md',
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
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: 'kb-abc',
      publishedTitle: '砚/备份/备份策略.md',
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

function askService(stream: AskService['stream']): AskService {
  return {
    ask: vi.fn(async () => message()),
    stream,
    feedback: vi.fn(async () => {}),
  };
}

function setup(stream: AskService['stream']) {
  const sessions: ChatSessionStore = createChatSessionStore({ clock, ids });
  const onOpenNote = vi.fn();
  const onNotice = vi.fn();
  renderWithServices(
    <ChatView
      ask={askService(stream)}
      sessions={sessions}
      onOpenNote={onOpenNote}
      onNotice={onNotice}
    />,
    services,
  );
  return { sessions, onOpenNote, onNotice };
}

async function ask(question = '备份怎么做') {
  await userEvent.type(screen.getByLabelText('向知识库提问'), question);
  await userEvent.click(screen.getByTestId('chat-send'));
}

afterEach(() => {
  window.location.hash = '#/workspace';
  window.localStorage.clear();
});

test('对话逐段渲染后给出完整答案，引用进检查器并可回跳', async () => {
  const stream = vi.fn(
    async (_question: string, handlers: { onDelta?: (text: string) => void }) => {
      handlers.onDelta?.('每周');
      handlers.onDelta?.('全量备份。');
      return message();
    },
  );
  const { onOpenNote, sessions } = setup(stream);

  await ask();

  expect(await screen.findByText('每周做一次全量备份。')).toBeInTheDocument();
  expect(sessions.getSnapshot().sessions[0]?.title).toBe('备份怎么做');
  expect(screen.getAllByTestId('chat-answer')).toHaveLength(1);

  await userEvent.click(screen.getAllByTestId('citation-chip')[0]!);
  const inspector = screen.getByTestId('citation-inspector');
  expect(inspector).toHaveTextContent('砚/备份/备份策略.md');
  expect(inspector).toHaveTextContent('## 频率');
  expect(inspector).toHaveTextContent('c1');

  await userEvent.click(screen.getByTestId('citation-open'));
  expect(onOpenNote).toHaveBeenCalledWith('note-a');
});

test('停止生成会真正中断请求并标记已停止，不显示为失败', async () => {
  let handlers: { onDelta?: (text: string) => void; signal?: AbortSignal } = {};
  const stream = vi.fn(
    (_question: string, next: { onDelta?: (text: string) => void; signal?: AbortSignal }) =>
      new Promise<AskMessage>((_resolve, reject) => {
        handlers = next;
        next.onDelta?.('半句');
        next.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  );
  setup(stream);

  await ask();
  await waitFor(() => expect(screen.getByTestId('chat-streaming')).toHaveTextContent('半句'));
  await userEvent.click(screen.getByTestId('chat-stop'));

  await waitFor(() => expect(handlers.signal?.aborted).toBe(true));
  expect(await screen.findByText('已停止生成')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('失败在消息内显示错误，并保留重新生成入口', async () => {
  const stream = vi.fn(async () => {
    throw new Error('无法连接 RAG：http://127.0.0.1:8010');
  });
  setup(stream);

  await ask();
  expect(await screen.findByRole('alert')).toHaveTextContent('无法连接 RAG');
  expect(screen.getByTestId('chat-regenerate')).toBeInTheDocument();
});

test('新对话、切换与删除会话，空问题不发送', async () => {
  const stream = vi.fn(async () => message());
  const { sessions } = setup(stream);

  expect(screen.getByTestId('chat-send')).toBeDisabled();
  await ask();
  await screen.findByText('每周做一次全量备份。');

  await userEvent.click(screen.getByTestId('chat-new'));
  expect(screen.getAllByTestId('chat-session')).toHaveLength(2);
  expect(sessions.getSnapshot().sessions).toHaveLength(2);

  await userEvent.click(screen.getAllByTestId('chat-delete')[1]!);
  expect(screen.getAllByTestId('chat-session')).toHaveLength(1);
  expect(stream).toHaveBeenCalledTimes(1);
});

test('重新生成会复用原问题并重新流式渲染', async () => {
  let round = 0;
  const stream = vi.fn(
    async (_question: string, handlers: { onDelta?: (text: string) => void }) => {
      round += 1;
      handlers.onDelta?.(round === 1 ? '第一版' : '重答');
      return round === 1 ? message() : message({ answer: '重答后的完整答案。' });
    },
  );
  setup(stream);

  await ask();
  await screen.findByText('每周做一次全量备份。');
  await userEvent.click(screen.getByTestId('chat-regenerate'));

  expect(await screen.findByText('重答后的完整答案。')).toBeInTheDocument();
  expect(stream).toHaveBeenCalledTimes(2);
  expect(stream).toHaveBeenLastCalledWith('备份怎么做', expect.any(Object));
});

test('复制答案写剪贴板并给出提示', async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  const { onNotice } = setup(async () => message());

  await ask();
  await screen.findByText('每周做一次全量备份。');
  await userEvent.click(screen.getByRole('button', { name: '复制' }));

  expect(writeText).toHaveBeenCalledWith('每周做一次全量备份。');
  expect(onNotice).toHaveBeenCalledWith('已复制回答');
});

test('复制失败时给出可操作提示，不静默', async () => {
  Object.defineProperty(navigator, 'clipboard', {
    value: {
      writeText: async () => {
        throw new Error('denied');
      },
    },
    configurable: true,
  });
  const { onNotice } = setup(async () => message());

  await ask();
  await screen.findByText('每周做一次全量备份。');
  await userEvent.click(screen.getByRole('button', { name: '复制' }));

  expect(onNotice).toHaveBeenCalledWith('复制失败：请手动选中文本');
});

test('App 路由：知识库显示占位说明，对话未注入时给出明确提示', async () => {
  const repository = createMemoryNoteRepository([], clock);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
  });
  await store.load();

  window.location.hash = '#/knowledge';
  const { unmount } = render(<App services={services} store={store} />);
  expect(screen.getByText(/知识库服务未接入：无法连接 RAG 桥/)).toBeInTheDocument();
  unmount();

  window.location.hash = '#/chat';
  render(<App services={services} store={store} />);
  expect(screen.getByText(/问答服务未接入/)).toBeInTheDocument();
});

test('Enter 发送，Shift+Enter 换行', async () => {
  const stream = vi.fn(async () => message());
  setup(stream);

  const input = screen.getByLabelText('向知识库提问');
  await userEvent.type(input, '第一行');
  await userEvent.keyboard('{Shift>}{Enter}{/Shift}');
  expect(input).toHaveValue('第一行\n');

  await userEvent.type(input, '备份怎么做');
  await userEvent.keyboard('{Enter}');
  expect(await screen.findByText('每周做一次全量备份。')).toBeInTheDocument();
  expect(stream).toHaveBeenCalledTimes(1);
});

test('点击会话可切换，列表高亮跟随 activeId', async () => {
  const stream = vi.fn(async () => message());
  const { sessions } = setup(stream);

  await ask();
  await screen.findByText('每周做一次全量备份。');
  await userEvent.click(screen.getByTestId('chat-new'));

  const firstId = sessions.getSnapshot().sessions[0]!.id;
  await userEvent.click(screen.getAllByTestId('chat-session')[0]!);
  expect(sessions.getSnapshot().activeId).toBe(firstId);
  expect(screen.getAllByTestId('chat-session')[0]).toHaveAttribute('aria-current', 'true');
});

test('空会话首问会更新标题；引用可展示版本提示与未定位原文', async () => {
  const stream = vi.fn(async () =>
    message({ citations: [citation({ stale: true, snippet: null, text: '旧片段' })] }),
  );
  const { sessions } = setup(stream);

  await userEvent.click(screen.getByTestId('chat-new'));
  await ask('备份怎么做');
  await screen.findByText('每周做一次全量备份。');
  expect(sessions.getSnapshot().sessions[0]?.title).toBe('备份怎么做');

  await userEvent.click(screen.getAllByTestId('citation-chip')[0]!);
  const inspector = screen.getByTestId('citation-inspector');
  expect(inspector).toHaveTextContent('正文已改动，当前展示基于旧版本');
  expect(inspector).toHaveTextContent('原文未定位');
  expect(inspector).toHaveTextContent('旧片段');
});

test('App 路由：对话视图提问后点引用回到工作台并打开笔记', async () => {
  const repository = createMemoryNoteRepository([note()], clock);
  const store = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: noPublishedRecords,
  });
  await store.load();
  window.location.hash = '#/chat';

  render(
    <App
      services={services}
      store={store}
      ask={{
        ask: vi.fn(async () => message()),
        stream: async (_question, handlers) => {
          handlers?.onDelta?.('每周');
          return message();
        },
        feedback: async () => {},
      }}
    />,
  );

  await ask();
  await screen.findByText('每周做一次全量备份。');
  await userEvent.click(screen.getAllByTestId('citation-chip')[0]!);
  await userEvent.click(screen.getByTestId('citation-open'));

  await waitFor(() => expect(window.location.hash).toBe('#/workspace'));
  await waitFor(() => expect(screen.getByLabelText('笔记标题')).toHaveValue('备份策略'));
});

test('顶栏收起左侧栏后对话历史整列隐藏，两翼都收起时消息区独占', () => {
  const sessions = createChatSessionStore({ clock, ids });
  const { rerender } = renderWithServices(
    <ChatView
      ask={askService(async () => message())}
      sessions={sessions}
      onOpenNote={vi.fn()}
      sidebar={{ collapsed: true, toggle: () => undefined }}
    />,
    services,
  );

  const chat = screen.getByTestId('chat-view');
  expect(chat.className).toContain('chat--sidebar-hidden');
  expect(screen.getByLabelText('对话历史')).not.toBeVisible();

  rerender(
    <ChatView
      ask={askService(async () => message())}
      sessions={sessions}
      onOpenNote={vi.fn()}
      sidebar={{ collapsed: true, toggle: () => undefined }}
      rail={{ collapsed: true, toggle: () => undefined }}
    />,
  );
  expect(screen.getByTestId('chat-view').className).toContain('chat--rail-hidden');
});

test('顶栏收起右栏后消息区让位，引用检查器隐藏', () => {
  const sessions = createChatSessionStore({ clock, ids });
  renderWithServices(
    <ChatView
      ask={askService(async () => message())}
      sessions={sessions}
      onOpenNote={vi.fn()}
      rail={{ collapsed: true, toggle: () => undefined }}
    />,
    services,
  );

  const chat = screen.getByTestId('chat-view');
  expect(chat.className).toContain('chat--rail-hidden');
  expect(screen.getByTestId('citation-inspector')).not.toBeVisible();
});

test('答案完成后可复制到剪贴板', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  setup(async (_question, handlers) => {
    handlers?.onDelta?.('每周全量备份。');
    return message();
  });

  await ask();
  await screen.findByTestId('chat-answer');
  await userEvent.click(screen.getByRole('button', { name: '复制' }));

  expect(writeText).toHaveBeenCalledWith('每周做一次全量备份。');
});

test('回答失败后可点重新生成，重新发起同一条提问', async () => {
  const stream = vi.fn(async () => {
    throw new Error('桥不可用');
  });
  setup(stream);

  await ask();
  await screen.findByText('桥不可用');
  await userEvent.click(screen.getByRole('button', { name: '重新生成' }));

  await waitFor(() => expect(stream).toHaveBeenCalledTimes(2));
});

test('助手回答按 Markdown 渲染：标题、列表、加粗、行内代码、代码块与表格', async () => {
  const markdown = [
    '## 备份频率',
    '',
    '- **每周**全量备份',
    '- 使用 `tar` 打包',
    '',
    '```ts',
    'const backup = true;',
    '```',
    '',
    '| 类型 | 周期 |',
    '| --- | --- |',
    '| 全量 | 每周 |',
  ].join('\n');
  setup(async (_question, handlers) => {
    handlers?.onDelta?.(markdown);
    return message({ answer: markdown });
  });

  await ask();
  await screen.findByTestId('chat-answer');

  expect(screen.getByRole('heading', { name: '备份频率' })).toBeInTheDocument();
  expect(document.querySelector('.chat-message__markdown strong')?.textContent).toBe('每周');
  expect(document.querySelector('.chat-message__markdown table')).not.toBeNull();
  expect(document.querySelector('.chat-message__markdown pre')?.textContent).toContain(
    'const backup = true;',
  );
});

test('多轮追问把当前会话最近消息作为 history 传给 RAG2', async () => {
  const stream = vi.fn(
    async (_question: string, handlers?: { onDelta?: (text: string) => void }) => {
      handlers?.onDelta?.('每周做一次全量备份。');
      return message();
    },
  );
  setup(stream);

  await ask('备份怎么做');
  await screen.findByTestId('chat-answer');
  await ask('增量呢');

  await waitFor(() => expect(stream).toHaveBeenCalledTimes(2));
  const secondHandlers = stream.mock.calls[1]?.[1] as { history?: unknown };
  expect(secondHandlers.history).toEqual([
    { role: 'user', content: '备份怎么做' },
    { role: 'assistant', content: '每周做一次全量备份。' },
  ]);
});

test('对话隐藏模型泄露的协议标签，围栏代码块里的字面量保持不变', async () => {
  const raw = [
    '答案开头',
    '<function_calls><invoke name="x">隐藏参数</invoke></function_calls>',
    '```xml',
    '<tool_call>keep</tool_call>',
    '```',
    '答案结尾',
  ].join('\n');
  const stream = vi.fn(
    async (_question: string, handlers: { onDelta?: (text: string) => void }) => {
      handlers.onDelta?.(raw);
      return message({ answer: raw });
    },
  );
  setup(stream);
  await ask();

  const answer = await screen.findByTestId('chat-answer');
  expect(answer.textContent).not.toContain('隐藏参数');
  expect(answer.textContent).not.toContain('function_calls');
  expect(answer.textContent).toContain('<tool_call>keep</tool_call>');
  expect(answer.textContent).toContain('答案开头');
  expect(answer.textContent).toContain('答案结尾');
});

test('回答底部按来源形制展示全部引用，行内引用序号点击定位并在侧栏高亮，标题和章节可回跳', async () => {
  const citations = [
    citation({ doc: '第一文档.md', noteId: 'note-1', chunkId: 'c1', section: '一' }),
    citation({ doc: '第二文档.md', noteId: 'note-2', chunkId: 'c2', section: '二' }),
  ];
  const stream = vi.fn(
    async (_question: string, handlers: { onDelta?: (text: string) => void }) => {
      handlers.onDelta?.('先看结论 [1]，再看补充 [2]。');
      return message({ answer: '先看结论 [1]，再看补充 [2]。', citations });
    },
  );
  const { onOpenNote } = setup(stream);

  await ask();
  await screen.findByText(/先看结论/);
  expect(screen.getByText('来源')).toBeInTheDocument();
  const chips = screen.getAllByTestId('citation-chip');
  expect(chips).toHaveLength(2);
  // 底部来源只显示文档图标，不显示数字序号；编号保留在行内徽标里。
  expect(chips[0]).toHaveTextContent('');
  expect(chips[0]).toHaveAttribute('aria-label', '引用 1：第一文档.md');
  // 不必点击，右侧已列出全部引用，但默认不高亮任何一条。
  expect(screen.getAllByTestId('citation-item')).toHaveLength(2);
  expect(screen.getAllByTestId('citation-item')[0]).toHaveAttribute('data-active', 'false');
  expect(screen.getAllByTestId('citation-item')[1]).toHaveAttribute('data-active', 'false');

  await userEvent.click(chips[1]!);
  expect(screen.getAllByTestId('citation-item')[1]).toHaveAttribute('data-active', 'true');
  expect(screen.getAllByTestId('citation-item')[0]).toHaveAttribute('data-active', 'false');

  // 高亮状态下直接点击另一条引用：pointerdown 不拦截引用触发元素，click 后切换定位到新引用。
  await userEvent.click(screen.getAllByTestId('citation-inline')[0]!);
  expect(screen.getAllByTestId('citation-item')[0]).toHaveAttribute('data-active', 'true');
  expect(screen.getAllByTestId('citation-item')[1]).toHaveAttribute('data-active', 'false');

  // 点击消息区空白处清除高亮，直到再次点击行内引用才重新定位。
  await userEvent.click(screen.getByTestId('chat-messages'));
  expect(screen.getAllByTestId('citation-item')[0]).toHaveAttribute('data-active', 'false');
  expect(screen.getAllByTestId('citation-item')[1]).toHaveAttribute('data-active', 'false');

  await userEvent.click(screen.getAllByTestId('citation-inline')[0]!);
  expect(screen.getAllByTestId('citation-item')[0]).toHaveAttribute('data-active', 'true');

  // 点击文档容器（非 Element 目标）同样安全清除，不会因为找不到 closest 抛错。
  fireEvent.pointerDown(document);
  expect(screen.getAllByTestId('citation-item')[0]).toHaveAttribute('data-active', 'false');

  await userEvent.click(screen.getAllByTestId('citation-inline')[0]!);
  expect(screen.getAllByTestId('citation-item')[0]).toHaveAttribute('data-active', 'true');

  await userEvent.click(screen.getAllByTestId('citation-title-button')[1]!);
  expect(onOpenNote).toHaveBeenCalledWith('note-2');
  await userEvent.click(screen.getAllByTestId('citation-section-button')[0]!);
  expect(onOpenNote).toHaveBeenCalledWith('note-1');
  await userEvent.click(screen.getAllByTestId('citation-item')[1]!);
  expect(onOpenNote).toHaveBeenLastCalledWith('note-2');
});

test('对话界面可选用长期提示词与技能、附带回忆，并在回答后自动生成与收藏回忆', async () => {
  const prompt = promptLibrary.save('chat', { name: '要点回答', content: '只用三行要点回答' });
  skillLibrary.save({ name: '引用规范', content: '每个结论后标引用' });
  memoryStore.collect('chat', '我偏好先结论后证据');
  const stream = vi.fn(
    async (_question: string, handlers: { onDelta?: (text: string) => void }) => {
      handlers.onDelta?.('回答正文');
      return message({ answer: '回答正文' });
    },
  );
  setup(stream);

  expect(screen.getByTestId('chat-greeting')).toHaveTextContent('你好，今天想整理什么？');
  await userEvent.selectOptions(screen.getByTestId('assistant-prompt-select'), prompt.id);
  await userEvent.type(screen.getByLabelText('向知识库提问'), '/引用');
  await userEvent.click(await screen.findByRole('option', { name: /引用规范/ }));
  expect(screen.getByTestId('chat-active-skill')).toHaveTextContent('技能：引用规范');
  await ask();

  await screen.findByText('回答正文');
  await waitFor(() => expect(stream).toHaveBeenCalledTimes(1));
  const handlers = stream.mock.calls[0]?.[1] as { extraPrompt?: string; memoryContext?: string };
  expect(handlers.extraPrompt).toContain('只用三行要点回答');
  expect(handlers.extraPrompt).toContain('引用规范');
  expect(handlers.memoryContext).toContain('我偏好先结论后证据');

  await waitFor(() =>
    expect(
      memoryStore
        .get('chat')
        .some((entry) => entry.source === 'auto' && entry.text.includes('最近提问：备份怎么做')),
    ).toBe(true),
  );
  await userEvent.click(screen.getByTestId('chat-collect-memory'));
  expect(
    memoryStore
      .get('chat')
      .some((entry) => entry.source === 'collected' && entry.text === '回答正文'),
  ).toBe(true);
});
