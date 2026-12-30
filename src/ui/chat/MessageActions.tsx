import type { AskCitation, ChatMessage } from '@services';
import { Icon } from '../shell/Icon';
import { useT } from '../i18n/locale-context';
import { useSpeechSnapshot } from '../speech/useSpeech';
import { toggleSpeech } from '../speech/speech-runtime';
import { stripModelProtocolXml } from './protocol-xml';

export interface MessageActionsProps {
  message: ChatMessage;
  streaming: boolean;
  onStop(): void;
  onRegenerate(message: ChatMessage): void;
  onCopy(text: string): void;
  onCollectMemory?(text: string): void;
}

/** 单条助手消息的操作区：停止 / 重新生成 / 复制。 */
export function MessageActions({
  message,
  streaming,
  onStop,
  onRegenerate,
  onCopy,
  onCollectMemory,
}: MessageActionsProps) {
  const t = useT();
  const speech = useSpeechSnapshot();
  if (message.role !== 'assistant') return null;
  const speechTask = `chat:${message.id}`;
  const speechText = stripModelProtocolXml(message.answer?.answer ?? message.text);
  const speaking = speech.taskId === speechTask;
  const speechActive =
    speaking && (speech.status === 'synthesizing' || speech.status === 'playing');
  return (
    <div className="chat-message__actions">
      {streaming && (
        <button
          type="button"
          className="button button--ghost"
          data-testid="chat-stop"
          onClick={onStop}
        >
          {t('chat.actions.stop')}
        </button>
      )}
      {message.status !== 'streaming' && message.question && (
        <button
          type="button"
          className="button button--ghost"
          data-testid="chat-regenerate"
          onClick={() => onRegenerate(message)}
        >
          {t('chat.actions.regenerate')}
        </button>
      )}
      {message.status === 'done' && (
        <button
          type="button"
          className="button button--ghost"
          onClick={() => onCopy(stripModelProtocolXml(message.answer?.answer ?? message.text))}
        >
          {t('common.copy')}
        </button>
      )}
      {message.status === 'done' && (
        <button
          type="button"
          className="button button--ghost"
          data-testid="chat-speak"
          disabled={speechText.trim() === ''}
          onClick={() => toggleSpeech(speechTask, speechText)}
        >
          {speechActive ? t('chat.actions.stopSpeaking') : t('chat.actions.speak')}
        </button>
      )}
      {speaking && speech.status !== 'idle' ? (
        <span
          className="settings-hint chat-message__speech"
          role="status"
          data-testid="chat-speech-status"
        >
          {speech.status === 'error'
            ? t('chat.actions.speechFailed', { reason: speech.error ?? '' })
            : speech.message}
        </span>
      ) : null}
      {message.status === 'done' && onCollectMemory && (
        <button
          type="button"
          className="button button--ghost"
          data-testid="chat-collect-memory"
          onClick={() =>
            onCollectMemory(stripModelProtocolXml(message.answer?.answer ?? message.text))
          }
        >
          {t('chat.actions.collectMemory')}
        </button>
      )}
    </div>
  );
}

export interface CitationChipsProps {
  citations: AskCitation[];
  /** 当前高亮的引用序号（0 起始）；未选中任何一条时为 null。 */
  selectedIndex: number | null;
  onSelect(index: number): void;
}

/**
 * 回答底部的来源区（AnythingLLM 形制）：左侧「来源」，右侧圆形文档图标按钮。
 * 编号只保留在正文行内徽标中，底部不显示数字；点选后定位右侧对应引用并高亮。
 */
export function CitationChips({ citations, selectedIndex, onSelect }: CitationChipsProps) {
  const t = useT();
  if (citations.length === 0) return null;
  return (
    <div className="chat-message__sources" aria-label={t('chat.citations.sources')}>
      <span className="chat-message__sources-label">{t('chat.citations.sources')}</span>
      <div className="chat-message__citations">
        {citations.map((citation, index) => (
          <button
            key={`${citation.doc}-${citation.chunkId ?? ''}-${index}`}
            type="button"
            className="citation-doc-chip"
            aria-label={t('chat.citations.chipAria', { index: index + 1, doc: citation.doc })}
            title={t('chat.citations.chipAria', { index: index + 1, doc: citation.doc })}
            aria-pressed={selectedIndex === index}
            data-testid="citation-chip"
            onClick={() => onSelect(index)}
          >
            <Icon name="file-text" size={14} />
          </button>
        ))}
      </div>
    </div>
  );
}
