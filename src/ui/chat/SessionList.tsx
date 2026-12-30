import { DEFAULT_LOCALE, translate } from '@kernel';
import type { Locale } from '@kernel';
import type { ChatGroup, ChatSession } from '@services';
import { useState } from 'react';
import type { DragEvent, FormEvent } from 'react';
import { useLocale, useT } from '../i18n/locale-context';
import { Icon } from '../shell/Icon';

export interface SessionListProps {
  sessions: ChatSession[];
  /** 自定义分组（文件夹）；不传时只显示按时间分组的默认列表。 */
  groups?: ChatGroup[];
  activeId: string | null;
  onCreate(): void;
  onSelect(id: string): void;
  onRemove(id: string): void;
  onCreateGroup?(name: string): void;
  onRemoveGroup?(id: string): void;
  onMoveSession?(sessionId: string, groupId: string | null): void;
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
export function groupSessions(
  sessions: ChatSession[],
  now = new Date(),
  locale: Locale = DEFAULT_LOCALE,
): SessionGroup[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const buckets: SessionGroup[] = [
    { key: 'today', label: translate(locale, 'chat.sessionGroup.today'), sessions: [] },
    { key: 'yesterday', label: translate(locale, 'chat.sessionGroup.yesterday'), sessions: [] },
    { key: 'week', label: translate(locale, 'chat.sessionGroup.week'), sessions: [] },
    { key: 'older', label: translate(locale, 'chat.sessionGroup.older'), sessions: [] },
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

/**
 * 会话列表：自定义分组（可折叠、可拖入/拖出）+ 未分组会话按时间折叠。
 * 拖动会话标题到自定义分组即归入该文件夹，拖回时间分组即取消归组。
 */
export function SessionList({
  sessions,
  groups = [],
  activeId,
  onCreate,
  onSelect,
  onRemove,
  onCreateGroup,
  onRemoveGroup,
  onMoveSession,
  hidden,
}: SessionListProps) {
  const t = useT();
  const locale = useLocale();
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const groupedIds = new Set(groups.map((group) => group.id));
  const ungrouped = sessions.filter(
    (session) => !session.groupId || !groupedIds.has(session.groupId),
  );
  const timeGroups = groupSessions(ungrouped, new Date(), locale);
  const canOrganize = Boolean(onCreateGroup || onRemoveGroup || onMoveSession);

  function submitGroup(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmed = groupName.trim();
    if (trimmed === '') return;
    onCreateGroup?.(trimmed);
    setGroupName('');
    setCreatingGroup(false);
  }

  function dragOver(event: DragEvent, key: string): void {
    if (!onMoveSession) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    setDropTarget(key);
  }

  function drop(event: DragEvent, groupId: string | null): void {
    if (!onMoveSession) return;
    event.preventDefault();
    const transfer = event.dataTransfer?.getData('text/plain') ?? '';
    const sessionId = draggingId ?? transfer;
    setDraggingId(null);
    setDropTarget(null);
    if (sessionId) onMoveSession(sessionId, groupId);
  }

  function renderSession(session: ChatSession) {
    return (
      <li
        key={session.id}
        className={`chat-sessions__item${
          draggingId === session.id ? ' chat-sessions__item--dragging' : ''
        }`}
        data-testid="chat-session-item"
        draggable={Boolean(onMoveSession)}
        onDragStart={(event) => {
          setDraggingId(session.id);
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', session.id);
          }
        }}
        onDragEnd={() => {
          setDraggingId(null);
          setDropTarget(null);
        }}
      >
        {onMoveSession ? (
          <span
            className="chat-sessions__grip"
            aria-hidden="true"
            title={t('chat.sessions.dragToGroup')}
          >
            <Icon name="grip" size={12} />
          </span>
        ) : null}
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
          <span className="chat-sessions__meta">
            {t('chat.session.messageCount', { count: session.messages.length })}
          </span>
        </button>
        <button
          type="button"
          className="button button--ghost button--icon button--danger-hover"
          data-testid="chat-delete"
          aria-label={t('chat.session.deleteAria', { title: session.title })}
          title={t('chat.session.deleteTitle')}
          onClick={() => onRemove(session.id)}
        >
          <Icon name="x" />
        </button>
      </li>
    );
  }

  return (
    <aside className="chat-sessions" aria-label={t('chat.sessions.historyAria')} hidden={hidden}>
      <div className="chat-sessions__head">
        <h2 className="card-title">{t('chat.sessions.title')}</h2>
        <div className="chat-sessions__head-actions">
          {canOrganize ? (
            <button
              type="button"
              className="button button--ghost button--icon"
              data-testid="chat-new-group"
              aria-label={t('chat.sessions.newGroup')}
              title={t('chat.sessions.newGroup')}
              aria-expanded={creatingGroup}
              onClick={() => setCreatingGroup((value) => !value)}
            >
              <Icon name="folder-plus" size={15} />
            </button>
          ) : null}
          <button
            type="button"
            className="button button--soft"
            data-testid="chat-new"
            onClick={onCreate}
          >
            <Icon name="plus" />
            {t('chat.defaultTitle')}
          </button>
        </div>
      </div>

      {creatingGroup ? (
        <form className="chat-group-create" data-testid="chat-group-form" onSubmit={submitGroup}>
          <input
            className="input"
            aria-label={t('chat.sessions.groupName')}
            placeholder={t('chat.sessions.groupName')}
            value={groupName}
            autoFocus
            onChange={(event) => setGroupName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setCreatingGroup(false);
                setGroupName('');
              }
            }}
          />
          <button
            type="submit"
            className="button button--soft"
            data-testid="chat-group-create-submit"
            disabled={groupName.trim() === ''}
          >
            {t('chat.sessions.addGroup')}
          </button>
        </form>
      ) : null}

      {groups.map((group) => {
        const items = sessions.filter((session) => session.groupId === group.id);
        const dropKey = `group:${group.id}`;
        return (
          <details
            key={group.id}
            className={`chat-group chat-group--folder${
              dropTarget === dropKey ? ' chat-group--drop' : ''
            }`}
            data-testid="chat-folder"
            open
            onDragOver={(event) => dragOver(event, dropKey)}
            onDrop={(event) => drop(event, group.id)}
          >
            <summary className="chat-group__summary">
              <Icon name="folder" size={13} />
              <span className="chat-group__name">{group.name}</span>
              <span className="chat-group__count">{items.length}</span>
            </summary>
            {onRemoveGroup ? (
              <div className="chat-folder__tools">
                <button
                  type="button"
                  className="chat-folder__delete"
                  data-testid="chat-group-delete"
                  title={t('chat.sessions.deleteGroupTitle')}
                  onClick={() => onRemoveGroup(group.id)}
                >
                  {t('chat.sessions.deleteGroup')}
                </button>
              </div>
            ) : null}
            {items.length === 0 ? (
              <p className="chat-group__empty">{t('chat.sessions.dropHint')}</p>
            ) : (
              <ul className="chat-sessions__list">{items.map(renderSession)}</ul>
            )}
          </details>
        );
      })}

      {timeGroups.map((group) => {
        const dropKey = `time:${group.key}`;
        return (
          <details
            className={`chat-group${dropTarget === dropKey ? ' chat-group--drop' : ''}`}
            key={group.key}
            open
            onDragOver={(event) => dragOver(event, dropKey)}
            onDrop={(event) => drop(event, null)}
          >
            <summary className="chat-group__summary">
              <span>{group.label}</span>
              <span className="chat-group__count">{group.sessions.length}</span>
            </summary>
            <ul className="chat-sessions__list">{group.sessions.map(renderSession)}</ul>
          </details>
        );
      })}

      {timeGroups.length === 0 && groups.length === 0 ? (
        <p className="empty-hint">{t('chat.sessions.empty')}</p>
      ) : null}
    </aside>
  );
}
