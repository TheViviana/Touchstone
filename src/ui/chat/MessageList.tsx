import type { AskCitation, ChatMessage } from '@services';
import { useEffect, useRef } from 'react';
import { MarkdownView } from '../markdown/MarkdownView';
import { CitationChips, MessageActions } from './Composer';
import { stripModelProtocolXml } from './protocol-xml';

export interface MessageListProps {
  messages: ChatMessage[];
  streamingId: string | null;
  selected: AskCitation | null;
  onSelectCitation(citation: AskCitation): void;
  onStop(): void;
  onRegenerate(message: ChatMessage): void;
  onCopy(text: string): void;
}

/** 消息流：用户/助手分列，助手流式时逐段追加，完成后再显示引用编号与操作。 */
export function MessageList({
  messages,
  streamingId,
  selected,
  onSelectCitation,
  onStop,
  onRegenerate,
  onCopy,
}: MessageListProps) {
  const endRef = useRef<HTMLDivElement | null>(null);
  const last = messages[messages.length - 1];

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages.length, last?.text]);

  if (messages.length === 0) {
    return (
      <section className="chat-messages chat-messages--empty" aria-label="对话消息">
        <p className="empty-hint">
          向已发布的知识库提问。答案会逐段返回，引用编号可点开查看原文并回到笔记。
        </p>
      </section>
    );
  }

  return (
    <section className="chat-messages" aria-label="对话消息" data-testid="chat-messages">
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
                  source={stripModelProtocolXml(message.answer?.answer ?? message.text)}
                  className="chat-message__markdown"
                />
                {message.status === 'stopped' && <p className="chat-message__meta">已停止生成</p>}
                {message.answer && (
                  <CitationChips
                    citations={message.answer.citations}
                    selected={selected}
                    onSelect={onSelectCitation}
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
            />
          </article>
        ),
      )}
      <div ref={endRef} />
    </section>
  );
}
