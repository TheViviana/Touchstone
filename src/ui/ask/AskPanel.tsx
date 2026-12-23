import type { FormEvent } from 'react';
import { useState } from 'react';
import type { AskFeedback, AskMessage } from '@services';
import { CitationCard } from './CitationCard';

export interface AskPanelProps {
  /** 提问：第二个参数是流式增量回调；不传时按一次性回答处理。 */
  ask: (question: string, onDelta?: (text: string) => void) => Promise<AskMessage>;
  onOpenNote: (noteId: string) => void;
  /** 反馈链路；未注入时不渲染可点的反馈（没有 trace_id 也不可点）。 */
  onFeedback?: (input: AskFeedback) => Promise<void>;
}

export function AskPanel({ ask, onOpenNote, onFeedback }: AskPanelProps) {
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState(false);
  const [partial, setPartial] = useState('');
  const [message, setMessage] = useState<AskMessage | null>(null);
  const [error, setError] = useState('');
  const [vote, setVote] = useState<'up' | 'down' | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length === 0 || pending) return;
    setPending(true);
    setPartial('');
    setError('');
    setVote(null);
    setMessage(null);
    try {
      // 先逐段渲染增量，收尾再换成 `done` 的完整答案与引用，避免闪烁两份内容。
      setMessage(await ask(trimmed, (text) => setPartial((previous) => previous + text)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '提问失败，请稍后重试');
    } finally {
      setPending(false);
      setPartial('');
    }
  }

  async function rate(next: 'up' | 'down') {
    if (!message?.traceId || !onFeedback) return;
    try {
      await onFeedback({ traceId: message.traceId, vote: next });
      setVote(next);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '反馈未能送达');
    }
  }

  const traceId = message?.traceId ?? '';
  const canRate = traceId.length > 0 && Boolean(onFeedback);

  return (
    <section className="ask-panel" aria-label="问答">
      <h2 className="column-title">问答</h2>
      <form className="ask-panel__form" onSubmit={(event) => void submit(event)}>
        <input
          className="input"
          aria-label="向知识库提问"
          placeholder="问点什么…"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
        <button type="submit" className="button button--accent" disabled={pending}>
          {pending ? '检索中…' : '提问'}
        </button>
      </form>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      {pending && (
        <div className="ask-panel__answer" data-testid="ask-streaming" aria-live="polite">
          <p className="ask-panel__text">{partial || '检索中…'}</p>
          <p className="ask-panel__meta">生成中…（逐段返回，完成后给出引用）</p>
        </div>
      )}
      {message && (
        <div className="ask-panel__answer" data-testid="ask-answer">
          <p className="ask-panel__text">{message.answer}</p>
          <p className="ask-panel__meta">
            追踪 {message.traceId ?? '—'} · {message.citations.length} 条引用
          </p>
          <div className="ask-panel__citations">
            {message.citations.map((citation) => (
              <CitationCard
                key={`${citation.doc}-${citation.chunkId ?? ''}-${citation.text ?? ''}`}
                citation={citation}
                onOpen={onOpenNote}
              />
            ))}
          </div>
          <div className="ask-panel__feedback" role="group" aria-label="答案反馈">
            <button
              type="button"
              className="button button--chip"
              aria-pressed={vote === 'up'}
              disabled={!canRate}
              onClick={() => void rate('up')}
            >
              有帮助
            </button>
            <button
              type="button"
              className="button button--chip"
              aria-pressed={vote === 'down'}
              disabled={!canRate}
              onClick={() => void rate('down')}
            >
              没用
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
