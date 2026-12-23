import type { ChatSession } from '@services';
import { Icon } from '../shell/Icon';

export interface SessionListProps {
  sessions: ChatSession[];
  activeId: string | null;
  onCreate(): void;
  onSelect(id: string): void;
  onRemove(id: string): void;
  /** 顶栏左栏按钮收起整列对话历史。 */
  hidden?: boolean;
}

export interface SessionGroup {
  key: 'today' | 'yesterday' | 'week' | 'older';
  label: string;
  sessions: ChatSession[];
}

const DAY = 86_400_000;

/** 按最近活动把会话分成「今天 / 昨天 / 本周 / 更早」，供折叠分组使用。 */
export function groupSessions(sessions: ChatSession[], now = new Date()): SessionGroup[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const buckets: SessionGroup[] = [
    { key: 'today', label: '今天', sessions: [] },
    { key: 'yesterday', label: '昨天', sessions: [] },
    { key: 'week', label: '本周', sessions: [] },
    { key: 'older', label: '更早', sessions: [] },
  ];
  for (const session of sessions) {
    const time = new Date(session.updatedAt || session.createdAt).getTime();
    const index = Number.isNaN(time)
      ? 3
      : time >= startOfToday
        ? 0
        : time >= startOfToday - DAY
          ? 1
          : time >= startOfToday - 6 * DAY
            ? 2
            : 3;
    buckets[index]?.sessions.push(session);
  }
  return buckets.filter((bucket) => bucket.sessions.length > 0);
}

/** 会话列表：按时间分组折叠，组内可新建、切换、删除；标题取首个问题。 */
export function SessionList({
  sessions,
  activeId,
  onCreate,
  onSelect,
  onRemove,
  hidden,
}: SessionListProps) {
  const groups = groupSessions(sessions);
  return (
    <aside className="chat-sessions" aria-label="对话历史" hidden={hidden}>
      <div className="chat-sessions__head">
        <h2 className="card-title">对话</h2>
        <button
          type="button"
          className="button button--soft"
          data-testid="chat-new"
          onClick={onCreate}
        >
          <Icon name="plus" />
          新对话
        </button>
      </div>
      {groups.length === 0 ? (
        <p className="empty-hint">还没有对话，问第一个问题就会自动创建。</p>
      ) : (
        groups.map((group) => (
          <details className="chat-group" open key={group.key}>
            <summary className="chat-group__summary">
              <span>{group.label}</span>
              <span className="chat-group__count">{group.sessions.length}</span>
            </summary>
            <ul className="chat-sessions__list">
              {group.sessions.map((session) => (
                <li key={session.id} className="chat-sessions__item">
                  <button
                    type="button"
                    className={`chat-sessions__select${
                      session.id === activeId ? ' chat-sessions__select--active' : ''
                    }`}
                    data-testid="chat-session"
                    aria-current={session.id === activeId ? 'true' : undefined}
                    onClick={() => onSelect(session.id)}
                  >
                    <span className="chat-sessions__title">{session.title}</span>
                    <span className="chat-sessions__meta">{session.messages.length} 条</span>
                  </button>
                  <button
                    type="button"
                    className="button button--ghost button--icon button--danger-hover"
                    data-testid="chat-delete"
                    aria-label={`删除对话 ${session.title}`}
                    title="删除对话"
                    onClick={() => onRemove(session.id)}
                  >
                    <Icon name="x" />
                  </button>
                </li>
              ))}
            </ul>
          </details>
        ))
      )}
    </aside>
  );
}
