import type { ChatSession } from '@services';

export interface SessionListProps {
  sessions: ChatSession[];
  activeId: string | null;
  onCreate(): void;
  onSelect(id: string): void;
  onRemove(id: string): void;
}

/** 会话列表：新建、切换、删除；标题取首个问题，空会话显示默认名。 */
export function SessionList({
  sessions,
  activeId,
  onCreate,
  onSelect,
  onRemove,
}: SessionListProps) {
  return (
    <aside className="chat-sessions" aria-label="对话历史">
      <div className="chat-sessions__head">
        <h2 className="column-title">对话</h2>
        <button
          type="button"
          className="button button--chip"
          data-testid="chat-new"
          onClick={onCreate}
        >
          新对话
        </button>
      </div>
      {sessions.length === 0 ? (
        <p className="empty-hint">还没有对话，问第一个问题就会自动创建。</p>
      ) : (
        <ul className="chat-sessions__list">
          {sessions.map((session) => (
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
                className="button button--chip"
                data-testid="chat-delete"
                aria-label={`删除对话 ${session.title}`}
                onClick={() => onRemove(session.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
