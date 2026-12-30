import type { MessageKey } from '@kernel';
import type { AgentDraftProposal, AgentToolEvent } from '@services';
import { useT } from '../i18n/locale-context';

export interface ToolCallCardsProps {
  events: readonly AgentToolEvent[];
  /** 用户确认把 propose_note 草稿写入 staging/ 待审核区。 */
  onConfirmDraft?(proposal: AgentDraftProposal): void;
  confirmingId?: string | null;
}

const TOOL_LABEL_KEY: Record<string, MessageKey> = {
  search_notes: 'chat.tool.search_notes',
  read_passage: 'chat.tool.read_passage',
  list_published: 'chat.tool.list_published',
  propose_note: 'chat.tool.propose_note',
};

const STATUS_KEY: Record<AgentToolEvent['status'], MessageKey> = {
  running: 'chat.tool.status.running',
  done: 'chat.tool.status.done',
  error: 'chat.tool.status.error',
  'awaiting-confirm': 'chat.tool.status.awaitingConfirm',
  confirmed: 'chat.tool.status.confirmed',
};

/** 对话内工具调用卡片：只展示当前轮临时事件（不落盘）；默认关闭时不渲染。 */
export function ToolCallCards({ events, onConfirmDraft, confirmingId = null }: ToolCallCardsProps) {
  const t = useT();
  if (events.length === 0) return null;
  const toolLabel = (name: string): string => {
    const key = TOOL_LABEL_KEY[name];
    return key ? t(key) : name;
  };
  return (
    <section
      className="tool-calls"
      data-testid="tool-call-list"
      aria-label={t('chat.tool.listAria')}
    >
      {events.map((event) => (
        <article
          key={event.id}
          className={`tool-call tool-call--${event.status}`}
          data-testid="tool-call"
          data-tool={event.name}
          data-status={event.status}
        >
          <header className="tool-call__head">
            <span className="tool-call__name" data-testid="tool-call-name">
              {toolLabel(event.name)}
            </span>
            <span className="tool-call__status" data-testid="tool-call-status">
              {t(STATUS_KEY[event.status])}
            </span>
          </header>
          {event.argsSummary && (
            <p className="tool-call__args" data-testid="tool-call-args">
              {event.argsSummary}
            </p>
          )}
          {event.result && (
            <p className="tool-call__result" data-testid="tool-call-result">
              {event.result}
            </p>
          )}
          {event.error && (
            <p className="tool-call__error" role="alert" data-testid="tool-call-error">
              {event.error}
            </p>
          )}
          {event.status === 'awaiting-confirm' && event.draft && onConfirmDraft && (
            <button
              type="button"
              className="button button--primary tool-call__confirm"
              data-testid="tool-confirm-draft"
              disabled={confirmingId === event.id}
              onClick={() => onConfirmDraft(event.draft!)}
            >
              {confirmingId === event.id ? t('chat.tool.writing') : t('chat.tool.confirmDraft')}
            </button>
          )}
        </article>
      ))}
    </section>
  );
}
