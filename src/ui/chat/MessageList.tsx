import { badgeOf } from '@kernel';
import type { MessageKey } from '@kernel';
import type { AgentDraftProposal, AgentToolEvent, AnswerCheckReport, ChatMessage } from '@services';
import { useEffect, useRef } from 'react';
import { errorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { MarkdownView } from '../markdown/MarkdownView';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorHelpHandler } from '../shell/error-help';
import { linkCitationMarkers } from './citation-markers';
import { CitationChips, MessageActions } from './Composer';
import { stripModelProtocolXml } from './protocol-xml';
import { ToolCallCards } from './ToolCallCards';
import { Icon } from '../shell/Icon';
import { skillVisual } from './skill-identity';

const CLAIM_LABEL_KEYS: Record<string, MessageKey> = {
  supported: 'chat.answerCheck.claim.supported',
  partial: 'chat.answerCheck.claim.partial',
  unsupported: 'chat.answerCheck.claim.unsupported',
  uncited: 'chat.answerCheck.claim.uncited',
};

export interface MessageListProps {
  messages: ChatMessage[];
  streamingId: string | null;
  /** 当前在右侧展示引用的回答消息 id；无选中时由 ChatView 取最近一条含引用的回答。 */
  activeMessageId: string | null;
  activeCitationIndex: number | null;
  onSelectCitation(messageId: string, index: number): void;
  /** 点击消息区空白处清除引用高亮，直到再次点击某个引用。 */
  onClearCitation(): void;
  onOpenExternal?: (url: string) => void;
  onStop(): void;
  onRegenerate(message: ChatMessage): void;
  onCopy(text: string): void;
  /** 当前空态问候语（名字 + 问候语），由应用壳或对话视图传入。 */
  greeting?: string;
  /** 把回答收藏为长期回忆。 */
  onCollectMemory?(text: string): void;
  /** 当前轮思考过程（不落盘）；只在对应助手消息上折叠展示。 */
  reasoning?: { messageId: string; text: string } | null;
  /** 引用核验报告（按消息 id）；仅配置 rag_self_check 非 off 时传入回调。 */
  checkReports?: Record<string, AnswerCheckReport>;
  checkingId?: string | null;
  onCheckAnswer?(message: ChatMessage): void;
  onSelectClaimCitation?(messageId: string, index: number): void;
  /** 受控工具调用卡片（按消息 id，仅当前轮临时状态，不落盘）。 */
  toolEvents?: Record<string, AgentToolEvent[]>;
  confirmingDraftId?: string | null;
  onConfirmDraft?(proposal: AgentDraftProposal): void;
}

/** 消息流：用户/助手分列，助手流式时逐段追加，完成后再显示引用编号与操作。 */
export function MessageList({
  messages,
  streamingId,
  activeMessageId,
  activeCitationIndex,
  onSelectCitation,
  onClearCitation,
  onOpenExternal,
  onStop,
  onRegenerate,
  onCopy,
  greeting,
  onCollectMemory,
  reasoning,
  checkReports,
  checkingId,
  onCheckAnswer,
  onSelectClaimCitation,
  toolEvents,
  confirmingDraftId,
  onConfirmDraft,
}: MessageListProps) {
  const t = useT();
  const locale = useLocale();
  const endRef = useRef<HTMLDivElement | null>(null);
  const last = messages[messages.length - 1];

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length, last?.text]);

  if (messages.length === 0) {
    return (
      <section className="chat-messages chat-messages--empty" aria-label={t('chat.messages.aria')}>
        {greeting ? (
          <h3 className="chat-empty__greeting" data-testid="chat-greeting">
            {greeting}
          </h3>
        ) : null}
        <p className="empty-hint">{t('chat.messages.emptyHint')}</p>
      </section>
    );
  }

  return (
    <section
      className="chat-messages"
      aria-label={t('chat.messages.aria')}
      data-testid="chat-messages"
      onClick={(event) => {
        const target = event.target as HTMLElement | null;
        if (
          target?.closest(
            '[data-testid="citation-chip"], [data-testid="citation-inline"], [data-testid="citation-item"]',
          )
        ) {
          return;
        }
        onClearCitation();
      }}
    >
      {messages.map((message) =>
        message.role === 'user' ? (
          <article
            key={message.id}
            className="chat-message chat-message--user"
            data-testid="chat-user"
          >
            <p className="chat-message__text">
              {message.skills?.map((skill) => (
                <span
                  key={skill.id}
                  className="chat-message__skill"
                  data-testid="chat-inline-skill"
                  title={t('chat.skill.usedTitle', { name: skill.name })}
                >
                  <span className="chat-message__skill-icon" aria-hidden="true">
                    <Icon name={skillVisual(skill).icon} size={13} />
                  </span>
                  {skill.name}
                </span>
              ))}
              {message.text}
            </p>
          </article>
        ) : (
          <article
            key={message.id}
            className="chat-message chat-message--assistant"
            data-testid="chat-answer"
          >
            {reasoning && reasoning.messageId === message.id && reasoning.text.trim() !== '' && (
              <details className="reasoning-fold" data-testid="chat-reasoning">
                <summary>{t('chat.reasoning.title')}</summary>
                <div className="reasoning-fold__text">{reasoning.text}</div>
              </details>
            )}
            <ToolCallCards
              events={toolEvents?.[message.id] ?? []}
              {...(onConfirmDraft ? { onConfirmDraft } : {})}
              confirmingId={confirmingDraftId ?? null}
            />
            {message.status === 'streaming' ? (
              <div className="chat-message__body" data-testid="chat-streaming" aria-live="polite">
                {stripModelProtocolXml(message.text) ? (
                  <MarkdownView
                    source={stripModelProtocolXml(message.text)}
                    className="chat-message__markdown"
                    onOpenExternal={onOpenExternal}
                  />
                ) : (
                  <p className="chat-message__text">{t('chat.messages.retrieving')}</p>
                )}
                <span className="chat-message__cursor" aria-hidden="true" />
              </div>
            ) : message.status === 'error' ? (
              (() => {
                const raw = Object.assign(new Error(message.error ?? ''), {
                  ...(message.code ? { code: message.code } : {}),
                });
                const display = errorDisplay(raw, t, 'chat.error.askFailed', locale);
                return (
                  <ErrorBanner
                    message={display.message}
                    detail={display.detail}
                    retryable={message.retryable}
                    code={display.code ?? message.code}
                    onHelp={errorHelpHandler(message.code ?? '', onOpenExternal)}
                    onRetry={() => onRegenerate(message)}
                  />
                );
              })()
            ) : (
              <>
                <MarkdownView
                  source={linkCitationMarkers(
                    stripModelProtocolXml(message.answer?.answer ?? message.text),
                    message.answer?.citations.length ?? 0,
                  )}
                  className="chat-message__markdown"
                  onOpenExternal={onOpenExternal}
                  onCitation={(index) => onSelectCitation(message.id, index)}
                />
                {message.status === 'stopped' && (
                  <p className="chat-message__meta">{t('chat.messages.stopped')}</p>
                )}
                {message.answer && (
                  <CitationChips
                    citations={message.answer.citations}
                    selectedIndex={activeMessageId === message.id ? activeCitationIndex : null}
                    onSelect={(index) => onSelectCitation(message.id, index)}
                  />
                )}
                {onCheckAnswer && (
                  <AnswerCheckPanel
                    report={checkReports?.[message.id]}
                    checking={checkingId === message.id}
                    onCheck={() => onCheckAnswer(message)}
                    onSelectCitation={(index) => onSelectClaimCitation?.(message.id, index)}
                  />
                )}
              </>
            )}
            <MessageActions
              message={message}
              streaming={streamingId === message.id}
              onStop={onStop}
              onRegenerate={onRegenerate}
              onCopy={onCopy}
              onCollectMemory={onCollectMemory}
            />
          </article>
        ),
      )}
      <div ref={endRef} />
    </section>
  );
}

/** 引用核验面板：按钮触发逐句核验，展示徽标与降级提示；未启用时整块不渲染。 */
function AnswerCheckPanel({
  report,
  checking,
  onCheck,
  onSelectCitation,
}: {
  report: AnswerCheckReport | undefined;
  checking: boolean;
  onCheck(): void;
  onSelectCitation(index: number): void;
}) {
  const t = useT();
  return (
    <section className="answer-check" data-testid="answer-check">
      <div className="answer-check__head">
        <button
          type="button"
          className="button button--ghost answer-check__button"
          data-testid="answer-check-button"
          disabled={checking}
          onClick={onCheck}
        >
          {checking
            ? t('chat.answerCheck.checking')
            : report
              ? t('chat.answerCheck.recheck')
              : t('chat.answerCheck.check')}
        </button>
        {report && (
          <span className="answer-check__summary" data-testid="answer-check-summary">
            {t('chat.answerCheck.summary', {
              supported: report.counts.supported,
              partial: report.counts.partial,
              unsupported: report.counts.unsupported,
              uncited: report.counts.uncited,
              unverified: report.counts.unverified,
            })}
          </span>
        )}
      </div>
      {report && (
        <>
          {report.degraded && (
            <p className="answer-check__notice" data-testid="answer-check-degraded">
              {t('chat.answerCheck.degraded', {
                reason: report.degradedReason ?? t('chat.answerCheck.degradedReasonFallback'),
              })}
            </p>
          )}
          {report.mode === 'blocking' && !report.canAdopt && (
            <p
              className="answer-check__notice answer-check__notice--block"
              data-testid="answer-check-blocked"
            >
              {t('chat.answerCheck.blocked')}
            </p>
          )}
          {report.claims.length > 0 && (
            <ol className="answer-check__claims">
              {report.claims.map((claim) => {
                const badge = badgeOf(claim.level);
                const labelKey = CLAIM_LABEL_KEYS[claim.level];
                return (
                  <li
                    key={claim.index}
                    className="answer-check__claim"
                    data-testid="claim-check"
                    data-level={claim.level}
                  >
                    <button
                      type="button"
                      className={`claim-badge claim-badge--${badge.tone}`}
                      disabled={claim.markers.length === 0}
                      title={
                        claim.reason ??
                        (claim.markers.length > 0
                          ? t('chat.answerCheck.locateCitation')
                          : undefined)
                      }
                      onClick={() => {
                        if (claim.markers.length > 0) onSelectCitation(claim.markers[0]! - 1);
                      }}
                    >
                      {labelKey ? t(labelKey) : badge.label}
                    </button>
                    <span className="answer-check__claim-text">{claim.text}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
    </section>
  );
}
