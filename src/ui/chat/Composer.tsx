import type { AskCitation, ChatMessage } from '@services';
import { stripModelProtocolXml } from './protocol-xml';
import { useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { Icon } from '../shell/Icon';

export interface ComposerProps {
  disabled: boolean;
  onSend(question: string): void;
}

/** 输入区：Enter 发送，Shift+Enter 换行；流式期间禁用，避免并发问题。 */
export function Composer({ disabled, onSend }: ComposerProps) {
  const [value, setValue] = useState('');

  function submit() {
    const trimmed = value.trim();
    if (trimmed.length === 0 || disabled) return;
    onSend(trimmed);
    setValue('');
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <form
      className="chat-composer"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        submit();
      }}
    >
      <textarea
        className="chat-composer__input"
        aria-label="向知识库提问"
        placeholder="问点什么…Enter 发送，Shift+Enter 换行"
        rows={3}
        value={value}
        disabled={disabled}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={handleKeyDown}
      />
      <div className="chat-composer__actions">
        <span className="chat-composer__hint">
          {disabled ? '生成中，可先停止再继续提问' : '答案来自已发布知识库'}
        </span>
        <button
          type="submit"
          className="button button--accent button--icon"
          data-testid="chat-send"
          aria-label="发送"
          title="发送"
          disabled={disabled || value.trim().length === 0}
        >
          <Icon name="send" />
        </button>
      </div>
    </form>
  );
}

export interface MessageActionsProps {
  message: ChatMessage;
  streaming: boolean;
  onStop(): void;
  onRegenerate(message: ChatMessage): void;
  onCopy(text: string): void;
}

/** 单条助手消息的操作区：停止 / 重新生成 / 复制。 */
export function MessageActions({
  message,
  streaming,
  onStop,
  onRegenerate,
  onCopy,
}: MessageActionsProps) {
  if (message.role !== 'assistant') return null;
  return (
    <div className="chat-message__actions">
      {streaming && (
        <button
          type="button"
          className="button button--ghost"
          data-testid="chat-stop"
          onClick={onStop}
        >
          停止生成
        </button>
      )}
      {message.status !== 'streaming' && message.question && (
        <button
          type="button"
          className="button button--ghost"
          data-testid="chat-regenerate"
          onClick={() => onRegenerate(message)}
        >
          重新生成
        </button>
      )}
      {message.status === 'done' && (
        <button
          type="button"
          className="button button--ghost"
          onClick={() => onCopy(stripModelProtocolXml(message.answer?.answer ?? message.text))}
        >
          复制
        </button>
      )}
    </div>
  );
}

export interface CitationChipsProps {
  citations: AskCitation[];
  selected: AskCitation | null;
  onSelect(citation: AskCitation): void;
}

/** 答案里的引用编号：点选后送到右侧检查器，不直接跳页面。 */
export function CitationChips({ citations, selected, onSelect }: CitationChipsProps) {
  if (citations.length === 0) return null;
  return (
    <div className="chat-message__citations" aria-label="引用">
      {citations.map((citation, index) => (
        <button
          key={`${citation.doc}-${citation.chunkId ?? ''}-${index}`}
          type="button"
          className="chip chip--index"
          aria-pressed={selected === citation}
          data-testid="citation-chip"
          onClick={() => onSelect(citation)}
        >
          {index + 1}
        </button>
      ))}
    </div>
  );
}
