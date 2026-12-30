import { DEFAULT_LOCALE, isRecord, translate } from '@kernel';
import type { Locale } from '@kernel';
import type { ChatHistoryStore, Clock, IdGenerator } from '@ports';
import type { AskCitation, AskMessage } from './ask-service';

export type ChatMessageStatus = 'streaming' | 'done' | 'error' | 'stopped';

/** 本轮实际使用的技能快照：保存名称用于消息内联展示，保存 id 供「重新生成」复用。 */
export interface ChatSkillRef {
  id: string;
  name: string;
}

/** 一条对话消息：助手消息在流式期间只更新 `text`，完成后补 `answer` 与引用。 */
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** 助手消息对应的原始问题，供「重新生成」复用。 */
  question?: string;
  /** 本轮使用的技能（可多个）；用户消息用于内联展示，助手消息用于重新生成复用。 */
  skills?: ChatSkillRef[];
  /** 完成后的完整消息（含引用映射）；流式期间为 undefined。 */
  answer?: AskMessage;
  status: ChatMessageStatus;
  error?: string;
  /** 错误是否明确可重试（来自结构化错误的 retryable 字段）。 */
  retryable?: boolean;
  /** 结构化错误码，用于统一错误横幅展示。 */
  code?: string;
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
  create(title?: string, options?: { locale?: Locale }): string;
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
  /** 立即把当前快照落盘，不等去抖定时器（测试与关窗前的收尾）。 */
  flush(): Promise<void>;
}

const MESSAGE_STATUS = new Set<ChatMessageStatus>(['streaming', 'done', 'error', 'stopped']);

function parseSnippet(value: unknown): { start: number; end: number } | null {
  if (!isRecord(value)) return null;
  const { start, end } = value;
  if (typeof start !== 'number' || typeof end !== 'number') return null;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return { start, end };
}

function parseCitation(value: unknown): AskCitation | null {
  if (!isRecord(value)) return null;
  const { doc, noteId } = value;
  if (typeof doc !== 'string' || doc === '') return null;
  if (!(noteId === null || typeof noteId === 'string')) return null;
  const citation: AskCitation = {
    doc,
    noteId,
    historical: value.historical === true,
    stale: value.stale === true,
    snippet: parseSnippet(value.snippet),
  };
  if (typeof value.chunkId === 'string') citation.chunkId = value.chunkId;
  if (typeof value.text === 'string') citation.text = value.text;
  if (typeof value.section === 'string') citation.section = value.section;
  if (typeof value.noteTitle === 'string') citation.noteTitle = value.noteTitle;
  if (typeof value.rrScore === 'number' && Number.isFinite(value.rrScore)) {
    citation.rrScore = value.rrScore;
  }
  return citation;
}

/**
 * 校验落盘的助手回答：必填字段缺失或引用形状不符就整条弃用（界面回退展示 `text`），
 * 避免半写或手工改过的会话文件在对话页读取 `answer.citations` 时抛错。
 */
function parseAnswer(value: unknown): AskMessage | null {
  if (!isRecord(value)) return null;
  const { question, answer, askedAt, citations } = value;
  if (typeof question !== 'string' || typeof answer !== 'string') return null;
  if (typeof askedAt !== 'string' || !Array.isArray(citations)) return null;
  const parsed: AskCitation[] = [];
  for (const item of citations) {
    const citation = parseCitation(item);
    if (!citation) return null;
    parsed.push(citation);
  }
  const message: AskMessage = { question, answer, askedAt, citations: parsed };
  if (typeof value.traceId === 'string') message.traceId = value.traceId;
  return message;
}

function parseMessage(value: unknown): ChatMessage | null {
  if (!isRecord(value)) return null;
  const { id, role, text, status, at } = value;
  if (typeof id !== 'string' || typeof text !== 'string' || typeof at !== 'string') return null;
  if (role !== 'user' && role !== 'assistant') return null;
  if (typeof status !== 'string' || !MESSAGE_STATUS.has(status as ChatMessageStatus)) return null;
  const message: ChatMessage = {
    id,
    role,
    text,
    // 重启后不可能还在流式：统一收敛成「已停止」，让「重新生成」可用。
    status: status === 'streaming' ? 'stopped' : (status as ChatMessageStatus),
    at,
  };
  if (typeof value.question === 'string') message.question = value.question;
  if (Array.isArray(value.skills)) {
    const skills = value.skills
      .map((item): ChatSkillRef | null => {
        if (!isRecord(item) || typeof item.id !== 'string' || typeof item.name !== 'string') {
          return null;
        }
        return { id: item.id, name: item.name };
      })
      .filter((item): item is ChatSkillRef => item !== null);
    if (skills.length > 0) message.skills = skills;
  }
  const answer = parseAnswer(value.answer);
  if (answer) message.answer = answer;
  if (typeof value.error === 'string') message.error = value.error;
  if (typeof value.retryable === 'boolean') message.retryable = value.retryable;
  if (typeof value.code === 'string') message.code = value.code;
  return message;
}

function parseSession(value: unknown): ChatSession | null {
  if (!isRecord(value)) return null;
  const { id, title, createdAt, updatedAt, groupId, messages } = value;
  if (typeof id !== 'string' || typeof title !== 'string') return null;
  if (typeof createdAt !== 'string' || typeof updatedAt !== 'string') return null;
  const session: ChatSession = {
    id,
    title,
    createdAt,
    updatedAt,
    messages: Array.isArray(messages)
      ? messages.map(parseMessage).filter((message): message is ChatMessage => message !== null)
      : [],
  };
  if (typeof groupId === 'string') session.groupId = groupId;
  return session;
}

function parseGroup(value: unknown): ChatGroup | null {
  if (!isRecord(value)) return null;
  const { id, name, createdAt } = value;
  if (typeof id !== 'string' || typeof name !== 'string' || typeof createdAt !== 'string') {
    return null;
  }
  return { id, name, createdAt };
}

/** 解析落盘快照：单条会话或分组损坏只丢那一条，整体不可解析才视为没有历史。 */
function parseSnapshot(raw: string): ChatSnapshot | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const groups = Array.isArray(parsed.groups)
    ? parsed.groups.map(parseGroup).filter((group): group is ChatGroup => group !== null)
    : [];
  const sessions = Array.isArray(parsed.sessions)
    ? parsed.sessions
        .map(parseSession)
        .filter((session): session is ChatSession => session !== null)
    : [];
  const activeId =
    typeof parsed.activeId === 'string' &&
    sessions.some((session) => session.id === parsed.activeId)
      ? parsed.activeId
      : (sessions[sessions.length - 1]?.id ?? null);
  return { sessions, groups, activeId };
}

export interface ChatSessionStoreDeps {
  clock: Clock;
  ids: IdGenerator;
  /** 对话历史端口；未注入时纯内存（浏览器预览与组件测试）。 */
  history?: ChatHistoryStore;
  /** 写盘去抖毫秒数，默认 400；测试传 0。 */
  debounceMs?: number;
  /** 写盘失败后的退避重试基数（毫秒），默认 1000；测试传小值。 */
  retryMs?: number;
}

/**
 * 对话会话的状态容器：构造后异步恢复 `.touchstone/chat/sessions.json`，
 * 之后每次变更去抖落盘（ADR 0048）。所有变更都替换顶层对象，
 * `useSyncExternalStore` 才能稳定感知。
 */
export function createChatSessionStore(deps: ChatSessionStoreDeps): ChatSessionStore {
  const listeners = new Set<() => void>();
  const { history } = deps;
  const debounceMs = deps.debounceMs ?? 400;
  const retryBaseMs = deps.retryMs ?? 1000;
  const MAX_RETRIES = 3;
  let state: ChatSnapshot = { sessions: [], groups: [], activeId: null };
  let timer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retries = 0;
  let dirty = false;
  let queue: Promise<void> = Promise.resolve();

  function notify() {
    for (const listener of listeners) listener();
  }

  function scheduleRetry() {
    if (!history || retryTimer !== null || retries >= MAX_RETRIES) return;
    const delay = retryBaseMs * 2 ** retries;
    retries += 1;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (dirty) void persist();
    }, delay);
    (retryTimer as unknown as { unref?: () => void }).unref?.();
  }

  function persist(): Promise<void> {
    if (!history || !dirty) return queue;
    dirty = false;
    const text = JSON.stringify(state);
    // 串行写盘：慢盘时也保证最后落盘的是最新快照。
    // 写盘失败必须把 dirty 还原：否则这批改动会被当成「已保存」，关窗前再 flush 也补不回来；
    // 同时按指数退避自动重试（最多 3 次），避免一次瞬时失败后再无写入时机。
    queue = queue
      .then(() => history.save(text))
      .then(() => {
        retries = 0;
      })
      .catch(() => {
        dirty = true;
        scheduleRetry();
      });
    return queue;
  }

  function scheduleSave() {
    if (!history) return;
    dirty = true;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void persist();
    }, debounceMs);
    // Node 测试环境里不应因为待写定时器而拖住进程退出。
    (timer as unknown as { unref?: () => void }).unref?.();
  }

  function commit(next: ChatSnapshot) {
    state = next;
    notify();
    scheduleSave();
  }

  async function hydrate() {
    if (!history) return;
    let raw: string | null;
    try {
      raw = await history.load();
    } catch {
      raw = null;
    }
    if (!raw) return;
    // 构造后用户可能已经开了新会话：已有内容就不覆盖。
    if (state.sessions.length > 0 || state.groups.length > 0) return;
    const restored = parseSnapshot(raw);
    if (!restored) return;
    state = restored;
    notify();
  }

  function updateSession(id: string, update: (session: ChatSession) => ChatSession) {
    commit({
      ...state,
      sessions: state.sessions.map((session) => (session.id === id ? update(session) : session)),
    });
  }

  void hydrate();

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    getSnapshot() {
      return state;
    },

    async flush() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      await persist();
    },

    create(title?: string, options?: { locale?: Locale }) {
      const now = deps.clock.now();
      const session: ChatSession = {
        id: deps.ids.next('chat'),
        title: title ?? translate(options?.locale ?? DEFAULT_LOCALE, 'chat.defaultTitle'),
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
