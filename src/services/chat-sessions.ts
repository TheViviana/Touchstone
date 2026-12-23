import type { Clock, IdGenerator } from '@ports';
import type { AskMessage } from './ask-service';

export type ChatMessageStatus = 'streaming' | 'done' | 'error' | 'stopped';

/** 一条对话消息：助手消息在流式期间只更新 `text`，完成后补 `answer` 与引用。 */
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** 助手消息对应的原始问题，供「重新生成」复用。 */
  question?: string;
  /** 完成后的完整消息（含引用映射）；流式期间为 undefined。 */
  answer?: AskMessage;
  status: ChatMessageStatus;
  error?: string;
  at: string;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface ChatSnapshot {
  sessions: ChatSession[];
  activeId: string | null;
}

export interface ChatSessionStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): ChatSnapshot;
  create(title?: string): string;
  select(id: string): void;
  remove(id: string): void;
  rename(id: string, title: string): void;
  append(sessionId: string, message: ChatMessage): void;
  patch(sessionId: string, messageId: string, patch: Partial<ChatMessage>): void;
}

/**
 * 对话会话的纯状态容器（P1 仅内存，P2 再接 `.touchstone/chat/`）。
 * 所有变更都替换顶层对象，`useSyncExternalStore` 才能稳定感知。
 */
export function createChatSessionStore(deps: { clock: Clock; ids: IdGenerator }): ChatSessionStore {
  const listeners = new Set<() => void>();
  let state: ChatSnapshot = { sessions: [], activeId: null };

  function commit(next: ChatSnapshot) {
    state = next;
    for (const listener of listeners) listener();
  }

  function updateSession(id: string, update: (session: ChatSession) => ChatSession) {
    commit({
      ...state,
      sessions: state.sessions.map((session) => (session.id === id ? update(session) : session)),
    });
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    getSnapshot() {
      return state;
    },

    create(title = '新对话') {
      const now = deps.clock.now();
      const session: ChatSession = {
        id: deps.ids.next('chat'),
        title,
        createdAt: now,
        updatedAt: now,
        messages: [],
      };
      commit({ sessions: [...state.sessions, session], activeId: session.id });
      return session.id;
    },

    select(id) {
      if (!state.sessions.some((session) => session.id === id)) return;
      commit({ ...state, activeId: id });
    },

    remove(id) {
      const sessions = state.sessions.filter((session) => session.id !== id);
      const activeId =
        state.activeId === id ? (sessions[sessions.length - 1]?.id ?? null) : state.activeId;
      commit({ sessions, activeId });
    },

    rename(id, title) {
      if (title.trim().length === 0) return;
      updateSession(id, (session) => ({ ...session, title: title.trim() }));
    },

    append(sessionId, message) {
      updateSession(sessionId, (session) => ({
        ...session,
        updatedAt: message.at,
        messages: [...session.messages, message],
      }));
    },

    patch(sessionId, messageId, patch) {
      updateSession(sessionId, (session) => ({
        ...session,
        updatedAt: deps.clock.now(),
        messages: session.messages.map((message) =>
          message.id === messageId ? { ...message, ...patch } : message,
        ),
      }));
    },
  };
}
