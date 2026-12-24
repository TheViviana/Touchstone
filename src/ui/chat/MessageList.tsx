import type { ChatMessage } from '@services';
import { useEffect, useRef } from 'react';
import { MarkdownView } from '../markdown/MarkdownView';
import { linkCitationMarkers } from './citation-markers';
import { CitationChips, MessageActions } from './Composer';
import { stripModelProtocolXml } from './protocol-xml';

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
}: MessageListProps) {
  const endRef = useRef<HTMLDivElement | null>(null);
  const last = messages[messages.length - 1];

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length, last?.text]);

  if (messages.length === 0) {
    return (
      <section className="chat-messages chat-messages--empty" aria-label="对话消息">
        {greeting ? (
          <h3 className="chat-empty__greeting" data-testid="chat-greeting">
            {greeting}
          </h3>
        ) : null}
        <p className="empty-hint">
          向已发布的知识库提问。答案会逐段返回，引用编号可点开查看原文并回到笔记。
        </p>
      </section>
    );
  }

  return (
    <section
      className="chat-messages"
      aria-label="对话消息"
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
            <p className="chat-message__text">{message.text}</p>
          </article>
        ) : (
          <article
            key={message.id}
            className="chat-message chat-message--assistant"
            data-testid="chat-answer"
          >
            {message.status === 'streaming' ? (
              <div className="chat-message__body" data-testid="chat-streaming" aria-live="polite">
                {stripModelProtocolXml(message.text) ? (
                  <MarkdownView
                    source={stripModelProtocolXml(message.text)}
                    className="chat-message__markdown"
                    onOpenExternal={onOpenExternal}
                  />
                ) : (
                  <p className="chat-message__text">检索中…</p>
                )}
                <span className="chat-message__cursor" aria-hidden="true" />
              </div>
            ) : message.status === 'error' ? (
              <p className="error-banner" role="alert">
                {message.error ?? '提问失败，请稍后重试'}
              </p>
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
                {message.status === 'stopped' && <p className="chat-message__meta">已停止生成</p>}
                {message.answer && (
                  <CitationChips
                    citations={message.answer.citations}
                    selectedIndex={activeMessageId === message.id ? activeCitationIndex : null}
                    onSelect={(index) => onSelectCitation(message.id, index)}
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
