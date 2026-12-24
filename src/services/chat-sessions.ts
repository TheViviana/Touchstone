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
  /** 自定义分组 id；null 或未设置表示仍在按时间分组的默认列表里。 */
  groupId?: string | null;
}

/** 用户自定义的对话分组（文件夹）：可新建、重命名、删除，会话可拖入/拖出。 */
export interface ChatGroup {
  id: string;
  name: string;
  createdAt: string;
}

export interface ChatSnapshot {
  sessions: ChatSession[];
  groups: ChatGroup[];
  activeId: string | null;
}

export interface ChatSessionStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): ChatSnapshot;
  create(title?: string): string;
  select(id: string): void;
  remove(id: string): void;
  rename(id: string, title: string): void;
  createGroup(name: string): string;
  renameGroup(id: string, name: string): void;
  removeGroup(id: string): void;
  moveSession(sessionId: string, groupId: string | null): void;
  /** 清空全部会话与分组（设置页「对话历史记录」使用）。 */
  clear(): void;
  append(sessionId: string, message: ChatMessage): void;
  patch(sessionId: string, messageId: string, patch: Partial<ChatMessage>): void;
}

/**
 * 对话会话的纯状态容器（P1 仅内存，P2 再接 `.touchstone/chat/`）。
 * 所有变更都替换顶层对象，`useSyncExternalStore` 才能稳定感知。
 */
export function createChatSessionStore(deps: { clock: Clock; ids: IdGenerator }): ChatSessionStore {
  const listeners = new Set<() => void>();
  let state: ChatSnapshot = { sessions: [], groups: [], activeId: null };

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
      commit({ ...state, sessions: [...state.sessions, session], activeId: session.id });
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
      commit({ ...state, sessions, activeId });
    },

    rename(id, title) {
      if (title.trim().length === 0) return;
      updateSession(id, (session) => ({ ...session, title: title.trim() }));
    },

    createGroup(name) {
      const trimmed = name.trim();
      if (trimmed === '') return '';
      const existing = state.groups.find((group) => group.name === trimmed);
      if (existing) return existing.id;
      const group: ChatGroup = {
        id: deps.ids.next('group'),
        name: trimmed,
        createdAt: deps.clock.now(),
      };
      commit({ ...state, groups: [...state.groups, group] });
      return group.id;
    },

    renameGroup(id, name) {
      const trimmed = name.trim();
      if (trimmed === '') return;
      commit({
        ...state,
        groups: state.groups.map((group) =>
          group.id === id ? { ...group, name: trimmed } : group,
        ),
      });
    },

    removeGroup(id) {
      if (!state.groups.some((group) => group.id === id)) return;
      commit({
        ...state,
        groups: state.groups.filter((group) => group.id !== id),
        sessions: state.sessions.map((session) =>
          session.groupId === id ? { ...session, groupId: null } : session,
        ),
      });
    },

    moveSession(sessionId, groupId) {
      if (!state.sessions.some((session) => session.id === sessionId)) return;
      if (groupId !== null && !state.groups.some((group) => group.id === groupId)) return;
      updateSession(sessionId, (session) => ({ ...session, groupId }));
    },

    append(sessionId, message) {
      updateSession(sessionId, (session) => ({
        ...session,
        updatedAt: message.at,
        messages: [...session.messages, message],
      }));
    },

    clear() {
      commit({ sessions: [], groups: [], activeId: null });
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
