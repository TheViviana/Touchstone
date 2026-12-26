import type { AgentDraftProposal, AgentToolEvent } from '@services';

export interface ToolCallCardsProps {
  events: readonly AgentToolEvent[];
  /** 用户确认把 propose_note 草稿写入 staging/ 待审核区。 */
  onConfirmDraft?(proposal: AgentDraftProposal): void;
  confirmingId?: string | null;
}

const TOOL_LABEL: Record<string, string> = {
  search_notes: '检索笔记',
  read_passage: '读取片段',
  list_published: '已发布清单',
  propose_note: '提出草稿',
};

const STATUS_LABEL: Record<AgentToolEvent['status'], string> = {
  running: '执行中…',
  done: '完成',
  error: '失败',
  'awaiting-confirm': '待确认',
  confirmed: '已写入审核台',
};

/** 对话内工具调用卡片：只展示当前轮临时事件（不落盘）；默认关闭时不渲染。 */
export function ToolCallCards({ events, onConfirmDraft, confirmingId = null }: ToolCallCardsProps) {
  if (events.length === 0) return null;
  return (
    <section className="tool-calls" data-testid="tool-call-list" aria-label="工具调用">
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
              {TOOL_LABEL[event.name] ?? event.name}
            </span>
            <span className="tool-call__status" data-testid="tool-call-status">
              {STATUS_LABEL[event.status]}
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
              {confirmingId === event.id ? '写入中…' : '确认写入草稿（仅审核台）'}
            </button>
          )}
        </article>
      ))}
    </section>
  );
}
