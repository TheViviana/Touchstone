import {
  loadSelectedChatModel,
  saveSelectedChatModel,
  type AskService,
  type ChatMessage,
  type ChatSessionStore,
  type SettingsService,
} from '@services';
import type { CollapsiblePanel } from '../shell/useCollapsible';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CitationInspector } from './CitationInspector';
import { ModelPicker } from './ModelPicker';
import { Composer } from './Composer';
import { MessageList } from './MessageList';
import { SessionList } from './SessionList';

export interface ChatViewProps {
  ask: AskService;
  sessions: ChatSessionStore;
  /** 设置服务：用于对话页模型选择器读取/保存模型与配置。 */
  settings?: SettingsService;
  /** 引用回跳：切回工作台并打开笔记，由组合根注入。 */
  onOpenNote(noteId: string): void;
  /** 外链用系统默认浏览器打开；未注入时保留原生锚点。 */
  onOpenExternal?: (url: string) => void;
  onNotice?(message: string): void;
  /** 右栏（引用检查器）折叠状态由顶栏按钮持有。 */
  rail?: CollapsiblePanel;
  sidebar?: CollapsiblePanel;
}

const messageId = () => `msg-${crypto.randomUUID()}`;

type ChatHistoryTurn = { role: 'user' | 'assistant'; content: string };

/** 取当前会话最近 6 条有效消息作为追问历史；错误、空回答与流式占位不送桥。 */
export function conversationHistory(messages: readonly ChatMessage[]): ChatHistoryTurn[] {
  const turns: ChatHistoryTurn[] = [];
  for (const message of messages) {
    if (message.role === 'user') {
      const content = message.text.trim();
      if (content !== '') turns.push({ role: 'user', content });
      continue;
    }
    if (message.status !== 'done' && message.status !== 'stopped') continue;
    const content = (message.answer?.answer ?? message.text).trim();
    if (content !== '') turns.push({ role: 'assistant', content });
  }
  return turns.slice(-20);
}

/** 从会话快照里读当前流式文本，追加时不需要把全文放在 React 状态里。 */
function textOf(sessions: ChatSessionStore, sessionId: string, messageIdValue: string): string {
  const session = sessions.getSnapshot().sessions.find((item) => item.id === sessionId);
  return session?.messages.find((item) => item.id === messageIdValue)?.text ?? '';
}

/**
 * 对话视图（P1）：会话列表 / 消息流 / 引用检查器三栏。
 * 会话状态由 services 的纯 store 持有，视图只负责编排流式生命周期与回跳。
 */
export function ChatView({
  ask,
  sessions,
  settings,
  onOpenNote,
  onOpenExternal,
  onNotice,
  rail,
  sidebar,
}: ChatViewProps) {
  const snapshot = useSyncExternalStore(
    sessions.subscribe,
    sessions.getSnapshot,
    sessions.getSnapshot,
  );
  const active = useMemo(
    () => snapshot.sessions.find((session) => session.id === snapshot.activeId) ?? null,
    [snapshot],
  );
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [activeCitationIndex, setActiveCitationIndex] = useState<number | null>(null);
  const [selectedModel, setSelectedModel] = useState<string>(() => loadSelectedChatModel());
  const aborter = useRef<AbortController | null>(null);

  async function runStream(
    sessionId: string,
    assistantId: string,
    question: string,
    history: ChatHistoryTurn[],
  ) {
    const controller = new AbortController();
    aborter.current = controller;
    setStreamingId(assistantId);
    try {
      const answer = await ask.stream(question, {
        signal: controller.signal,
        ...(history.length > 0 ? { history } : {}),
        ...(selectedModel ? { model: selectedModel } : {}),
        onDelta: (text) => {
          sessions.patch(sessionId, assistantId, {
            text: textOf(sessions, sessionId, assistantId) + text,
          });
        },
      });
      sessions.patch(sessionId, assistantId, {
        status: 'done',
        text: answer.answer,
        answer,
      });
      setSelectedMessageId(assistantId);
      // 右侧默认列出全部引用，但不高亮任何一条；由用户点击行内/底部引用后再变色定位。
      setActiveCitationIndex(null);
    } catch (error) {
      if (controller.signal.aborted) {
        sessions.patch(sessionId, assistantId, { status: 'stopped' });
        return;
      }
      sessions.patch(sessionId, assistantId, {
        status: 'error',
        error: error instanceof Error ? error.message : '提问失败，请稍后重试',
      });
    } finally {
      aborter.current = null;
      setStreamingId(null);
    }
  }

  function send(question: string) {
    if (streamingId) return;
    const history = conversationHistory(active?.messages ?? []);
    const title = question.slice(0, 24);
    const sessionId = active?.id ?? sessions.create(title);
    if (active && active.messages.length === 0) sessions.rename(sessionId, title);
    const now = new Date().toISOString();
    const userId = messageId();
    const assistantId = messageId();
    sessions.append(sessionId, {
      id: userId,
      role: 'user',
      text: question,
      status: 'done',
      at: now,
    });
    sessions.append(sessionId, {
      id: assistantId,
      role: 'assistant',
      text: '',
      question,
      status: 'streaming',
      at: now,
    });
    resetInspector();
    void runStream(sessionId, assistantId, question, history);
  }

  function regenerate(message: ChatMessage) {
    if (!active || streamingId || !message.question) return;
    const index = active.messages.findIndex((item) => item.id === message.id);
    const history = conversationHistory(index > 0 ? active.messages.slice(0, index) : []);
    sessions.patch(active.id, message.id, {
      status: 'streaming',
      text: '',
      error: undefined,
      answer: undefined,
    });
    resetInspector();
    void runStream(active.id, message.id, message.question, history);
  }

  function stop() {
    aborter.current?.abort();
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      onNotice?.('已复制回答');
    } catch {
      onNotice?.('复制失败：请手动选中文本');
    }
  }

  function resetInspector(): void {
    setSelectedMessageId(null);
    setActiveCitationIndex(null);
  }

  function selectCitation(messageId: string, index: number): void {
    setSelectedMessageId(messageId);
    setActiveCitationIndex(index);
  }

  // 引用高亮是临时定位态：点击页面任意非引用触发处（含消息区、侧栏和空白）即取消，
  // 直到再次点击行内徽标或底部文档图标才恢复。pointerdown 先清除，随后点击引用会重新置亮。
  useEffect(() => {
    if (activeCitationIndex === null) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('[data-testid="citation-chip"], [data-testid="citation-inline"]')
      ) {
        return;
      }
      setActiveCitationIndex(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [activeCitationIndex]);

  const messages = active?.messages ?? [];
  const lastAnswered = [...messages]
    .reverse()
    .find((message) => message.answer && message.answer.citations.length > 0);
  const inspectedMessage =
    messages.find((message) => message.id === selectedMessageId && message.answer) ?? lastAnswered;
  const inspectedCitations = inspectedMessage?.answer?.citations ?? [];
  const inspectedIndex =
    inspectedMessage && selectedMessageId === inspectedMessage.id ? activeCitationIndex : null;
  const chatClass = [
    'chat',
    rail?.collapsed ? 'chat--rail-hidden' : '',
    sidebar?.collapsed ? 'chat--sidebar-hidden' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={chatClass} data-testid="chat-view">
      <SessionList
        hidden={sidebar?.collapsed}
        sessions={snapshot.sessions}
        groups={snapshot.groups}
        activeId={snapshot.activeId}
        onCreate={() => {
          resetInspector();
          sessions.create();
        }}
        onSelect={(id) => {
          resetInspector();
          sessions.select(id);
        }}
        onRemove={(id) => {
          resetInspector();
          sessions.remove(id);
        }}
        onCreateGroup={sessions.createGroup}
        onRemoveGroup={sessions.removeGroup}
        onMoveSession={sessions.moveSession}
      />
      <div className="chat-main">
        <header className="chat-head">
          <h2 className="card-title">{active?.title || '新对话'}</h2>
          <ModelPicker
            settings={settings}
            value={selectedModel}
            disabled={streamingId !== null}
            onChange={(model) => {
              setSelectedModel(model);
              saveSelectedChatModel(model);
            }}
          />
        </header>
        <MessageList
          messages={messages}
          streamingId={streamingId}
          activeMessageId={inspectedMessage?.id ?? null}
          activeCitationIndex={inspectedIndex}
          onSelectCitation={selectCitation}
          onClearCitation={() => setActiveCitationIndex(null)}
          onOpenExternal={onOpenExternal}
          onStop={stop}
          onRegenerate={regenerate}
          onCopy={(text) => void copy(text)}
        />
        <Composer disabled={streamingId !== null} onSend={send} />
      </div>
      <CitationInspector
        citations={inspectedCitations}
        activeIndex={inspectedIndex}
        onOpenNote={onOpenNote}
        hidden={rail?.collapsed}
      />
    </div>
  );
}
