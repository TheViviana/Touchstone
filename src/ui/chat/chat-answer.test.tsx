import type { AskCitation, AskMessage, AskService, ChatSessionStore } from '@services';
import { createChatSessionStore } from '@services';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { ChatView } from './ChatView';

const services = createTestServices();
const { promptLibrary, skillLibrary, memoryStore } = services.assistant;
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

test('对话界面可选用长期提示词与技能、附带回忆，并在回答后自动生成与收藏回忆', async () => {
  promptLibrary.save('chat', { name: '要点回答', content: '只用三行要点回答' });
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
  await userEvent.click(screen.getByTestId('chat-header-more'));
  await userEvent.click(await screen.findByRole('option', { name: '要点回答' }));
  expect(screen.queryByTestId('assistant-prompt-select')).not.toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('向知识库提问'), '/引用');
  await userEvent.click(await screen.findByRole('option', { name: /引用规范/ }));
  await userEvent.keyboard('{Escape}');
  expect(screen.getByTestId('chat-active-skill')).toHaveTextContent('引用规范');
  await ask();

  await screen.findByText('回答正文');
  // 发送后不再保留输入区独立标签，技能以主色内联显示在用户消息正文中。
  expect(screen.queryByTestId('chat-active-skill')).not.toBeInTheDocument();
  expect(screen.getByTestId('chat-user')).toContainElement(screen.getByTestId('chat-inline-skill'));
  expect(screen.getByTestId('chat-inline-skill')).toHaveTextContent('引用规范');
  expect(screen.getByTestId('chat-user')).toHaveTextContent('备份怎么做');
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

test('选中内置「头脑风暴」时透传 allowGeneral 与技能正文，普通提问不透传', async () => {
  const stream = vi.fn(
    async (_question: string, handlers: { allowGeneral?: boolean; extraPrompt?: string }) => {
      void handlers;
      return message();
    },
  );
  setup(stream);
  await ask('普通问题');
  await waitFor(() => expect(stream).toHaveBeenCalledTimes(1));
  const plain = stream.mock.calls[0]?.[1] as { allowGeneral?: boolean };
  expect(plain.allowGeneral).toBeUndefined();

  await userEvent.type(screen.getByLabelText('向知识库提问'), '/头脑风暴 帮我想个新功能');
  await userEvent.click(screen.getByTestId('chat-send'));
  await waitFor(() => expect(stream).toHaveBeenCalledTimes(2));
  const handlers = stream.mock.calls[1]?.[1] as {
    allowGeneral?: boolean;
    extraPrompt?: string;
  };
  expect(handlers.allowGeneral).toBe(true);
  expect(handlers.extraPrompt).toContain('技能「头脑风暴」');
  expect(handlers.extraPrompt).toContain('# Brainstorming');
  expect(screen.getByTestId('chat-inline-skill')).toHaveTextContent('头脑风暴');
});

test('多个技能可叠加发送：正文内联展示全部技能且提示词合并', async () => {
  const outline = skillLibrary.save({ name: '叠加提纲', content: '先列提纲' });
  const rewrite = skillLibrary.save({ name: '叠加改写', content: '再润色措辞' });
  const stream = vi.fn(
    async (_question: string, handlers: { allowGeneral?: boolean; extraPrompt?: string }) => {
      void handlers;
      return message({ answer: '合并结果' });
    },
  );
  const { sessions } = setup(stream);
  const input = screen.getByLabelText('向知识库提问');
  await userEvent.type(input, '/叠加提纲');
  await userEvent.click(await screen.findByRole('option', { name: /叠加提纲/ }));
  await userEvent.type(input, '/叠加改写');
  await userEvent.click(await screen.findByRole('option', { name: /叠加改写/ }));
  await userEvent.keyboard('{Escape}');
  expect(screen.getAllByTestId('chat-active-skill')).toHaveLength(2);
  await userEvent.type(input, '整理这段内容');
  await userEvent.click(screen.getByTestId('chat-send'));
  await waitFor(() => expect(stream).toHaveBeenCalledTimes(1));
  const handlers = stream.mock.calls[0]?.[1] as { allowGeneral?: boolean; extraPrompt?: string };
  expect(handlers.extraPrompt).toContain('技能「叠加提纲」');
  expect(handlers.extraPrompt).toContain('技能「叠加改写」');
  expect(screen.getAllByTestId('chat-inline-skill').map((el) => el.textContent)).toEqual([
    '叠加提纲',
    '叠加改写',
  ]);
  const stored = sessions.getSnapshot().sessions[0]?.messages;
  expect(stored?.[0]?.skills).toEqual([
    { id: outline.id, name: '叠加提纲' },
    { id: rewrite.id, name: '叠加改写' },
  ]);
});

test('思考过程在对应回答上折叠展示且不写入会话文本', async () => {
  const stream = vi.fn(
    async (
      _question: string,
      handlers: { onDelta?: (text: string) => void; onReasoning?: (text: string) => void },
    ) => {
      handlers.onReasoning?.('先检索');
      handlers.onReasoning?.('再组织');
      handlers.onDelta?.('答案正文');
      return message({ answer: '答案正文' });
    },
  );
  const { sessions } = setup(stream);
  await ask('问题');
  const fold = await screen.findByTestId('chat-reasoning');
  expect(fold).toHaveTextContent('思考过程');
  expect(fold).toHaveTextContent('先检索再组织');
  expect(fold).not.toHaveTextContent('答案正文');
  const stored = sessions.getSnapshot().sessions[0]?.messages[1];
  expect(stored?.text).toBe('答案正文');
  expect(JSON.stringify(stored)).not.toContain('先检索');
});

test('引用核验：按钮触发逐句徽标，点击徽标定位引用；blocking 失败提示阻断', async () => {
  const sessions: ChatSessionStore = createChatSessionStore({ clock, ids });
  const stream = vi.fn(async (_q: string, handlers: { onDelta?: (t: string) => void }) => {
    handlers.onDelta?.('每周做一次全量备份 [1]。错误说法 [2]。');
    return message({
      answer: '每周做一次全量备份 [1]。错误说法 [2]。',
      citations: [citation(), citation({ doc: '恢复.md', chunkId: 'c2', text: '每季度演练' })],
    });
  });
  const verify = vi.fn(async () => ({
    mode: 'blocking' as const,
    claims: [
      { index: 0, text: '每周做一次全量备份 [1]。', markers: [1], level: 'supported' as const },
      {
        index: 1,
        text: '错误说法 [2]。',
        markers: [2],
        level: 'unsupported' as const,
        reason: '与证据相反',
      },
    ],
    counts: { total: 2, supported: 1, partial: 0, unsupported: 1, uncited: 0, unverified: 0 },
    failed: true,
    degraded: true,
    degradedReason: '模型不稳',
    checkedAt: clock.now(),
    canAdopt: false,
  }));
  renderWithServices(
    <ChatView
      ask={{ ...askService(stream), verify, verifyMode: () => 'blocking' }}
      sessions={sessions}
      onOpenNote={vi.fn()}
      onNotice={vi.fn()}
    />,
    services,
  );
  await ask('备份怎么做？');
  await screen.findByTestId('chat-answer');
  await userEvent.click(screen.getByTestId('answer-check-button'));
  const summary = await screen.findByTestId('answer-check-summary');
  expect(summary).toHaveTextContent('已核验 1');
  expect(screen.getAllByTestId('claim-check')).toHaveLength(2);
  expect(screen.getByTestId('answer-check-degraded')).toHaveTextContent('核验降级：模型不稳');
  expect(screen.getByTestId('answer-check-blocked')).toHaveTextContent('禁止把本回答写入待验证');
  expect(verify).toHaveBeenCalledWith(
    expect.objectContaining({ question: '备份怎么做？', answer: expect.stringContaining('[1]') }),
  );

  await userEvent.click(screen.getAllByTestId('claim-check')[1]!.querySelector('button')!);
  expect(screen.getByTestId('citation-inspector')).toHaveTextContent('恢复.md');
});

test('引用核验失败不打断对话，只提示原因', async () => {
  const sessions: ChatSessionStore = createChatSessionStore({ clock, ids });
  const stream = vi.fn(async (_q: string, handlers: { onDelta?: (t: string) => void }) => {
    handlers.onDelta?.('回答 [1]。');
    return message({ answer: '回答 [1]。' });
  });
  const onNotice = vi.fn();
  renderWithServices(
    <ChatView
      ask={{
        ...askService(stream),
        verify: vi.fn(async () => {
          throw new Error('核验服务不可用');
        }),
        verifyMode: () => 'advisory',
      }}
      sessions={sessions}
      onOpenNote={vi.fn()}
      onNotice={onNotice}
    />,
    services,
  );
  await ask('问题');
  await screen.findByTestId('answer-check-button');
  await userEvent.click(screen.getByTestId('answer-check-button'));
  await waitFor(() => expect(onNotice).toHaveBeenCalledWith('核验失败：核验服务不可用'));
  expect(screen.getByTestId('answer-check-button')).toHaveTextContent('核验引用');
});

test('未配置核验时不显示核验入口', async () => {
  const stream = vi.fn(async (_q: string, handlers: { onDelta?: (t: string) => void }) => {
    handlers.onDelta?.('回答。');
    return message({ answer: '回答。' });
  });
  setup(stream);
  await ask('问题');
  await screen.findByTestId('chat-answer');
  expect(screen.queryByTestId('answer-check')).not.toBeInTheDocument();
});

test('斜杠菜单与固定技能列表互斥，选中技能或点击空白后自动关闭', async () => {
  skillLibrary.save({ name: '浮窗技能', content: '测试浮窗' });
  setup(vi.fn(async () => message()));
  const input = screen.getByLabelText('向知识库提问');
  await userEvent.type(input, '/浮窗');
  expect(screen.getByTestId('chat-slash-menu')).toBeVisible();
  // 点击固定「技能」按钮打开列表时，斜杠菜单自动收起，不叠成两个浮窗。
  await userEvent.click(screen.getByTestId('chat-skill-trigger'));
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
  expect(screen.getByTestId('chat-skill-menu')).toBeVisible();
  await userEvent.click(screen.getByRole('option', { name: /浮窗技能/ }));
  expect(screen.queryByTestId('chat-skill-menu')).not.toBeInTheDocument();
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
  expect(screen.getByTestId('chat-active-skill')).toHaveTextContent('浮窗技能');

  // 斜杠菜单点击空白处收起。
  await userEvent.type(input, '/');
  expect(screen.getByTestId('chat-slash-menu')).toBeVisible();
  fireEvent.pointerDown(document.body);
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
});
