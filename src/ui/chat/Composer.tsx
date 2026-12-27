import type { AskCitation, ChatMessage, SkillItem } from '@services';
import { stripModelProtocolXml } from './protocol-xml';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactNode } from 'react';
import { Icon } from '../shell/Icon';
import { useSkills } from '../assistant/useAssistantLibrary';
import { useSpeechSnapshot } from '../speech/useSpeech';
import { toggleSpeech } from '../speech/speech-runtime';
import { DictationButton } from '../dictation/DictationButton';

export interface ComposerProps {
  disabled: boolean;
  onSend(question: string, skillId?: string | null): void;
  /** 当前生效的技能；为空时仅靠输入 `/` 临时调用。 */
  skillId?: string | null;
  onSkillChange?: (id: string | null) => void;
  /** 输入区左下角的工具组（问答界面的提示词、回忆浮窗、管理资料库）。 */
  toolbar?: ReactNode;
}

interface SlashToken {
  /** `/` 的位置。 */
  start: number;
  /** 光标位置（token 末尾，不含尾部空格）。 */
  end: number;
  query: string;
}

/** 输入区：Enter 发送，Shift+Enter 换行；输入 `/` 自动识别并唤出技能调用菜单。 */
export function Composer({ disabled, onSend, skillId, onSkillChange, toolbar }: ComposerProps) {
  const skills = useSkills();
  const [value, setValue] = useState('');
  const [slash, setSlash] = useState<SlashToken | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const pendingCursor = useRef<number | null>(null);
  const activeSkill = skills.find((skill) => skill.id === skillId) ?? null;
  const matches = useMemo(() => {
    if (!slash) return [];
    const query = slash.query.trim().toLowerCase();
    if (!query) return skills;
    return skills.filter(
      (skill) =>
        skill.name.toLowerCase().includes(query) || skill.description.toLowerCase().includes(query),
    );
  }, [slash, skills]);
  const activeSlashIndex = matches.length === 0 ? 0 : Math.min(slashIndex, matches.length - 1);

  useEffect(() => {
    const position = pendingCursor.current;
    if (position === null) return;
    pendingCursor.current = null;
    const input = inputRef.current;
    if (!input) return;
    const target = Math.min(position, input.value.length);
    input.focus();
    input.setSelectionRange(target, target);
  }, [value]);

  function detectSlash(next: string, cursor: number): void {
    const before = next.slice(0, cursor);
    const match = /(?:^|\s)\/([^\s/]*)$/.exec(before);
    if (!match) {
      setSlash(null);
      return;
    }
    const query = match[1] ?? '';
    setSlash({ start: cursor - query.length - 1, end: cursor, query });
    setSlashIndex(0);
  }

  function applySkill(skill: SkillItem): void {
    if (!slash) return;
    const before = value.slice(0, slash.start);
    const after = value.slice(slash.end);
    const next = `${before}${after}`.replace(/[ \t]{2,}/g, ' ');
    onSkillChange?.(skill.id);
    pendingCursor.current = before.length;
    setValue(next);
    setSlash(null);
  }

  /** 直接输入 `/技能名 问题` 时，在发送前自动拆出技能名并作为本次技能。 */
  function parseLeadingSkill(
    text: string,
  ): { question: string; skillId: string | null; skill: SkillItem } | null {
    const match = /^\/([^\s/]+)(?:\s+([\s\S]*))?$/.exec(text);
    if (!match) return null;
    const token = (match[1] ?? '').toLowerCase();
    const skill = skills.find(
      (item) => item.name.toLowerCase() === token || item.id.toLowerCase() === token,
    );
    if (!skill) return null;
    const question = (match[2] ?? '').trim();
    if (question === '') return null;
    return { question, skillId: skill.id, skill };
  }

  function submit() {
    const trimmed = value.trim();
    if (trimmed.length === 0 || disabled) return;
    const leading = parseLeadingSkill(trimmed);
    if (leading) {
      onSkillChange?.(leading.skillId);
      onSend(leading.question, leading.skillId);
    } else {
      onSend(trimmed);
    }
    setValue('');
    setSlash(null);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (slash) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (matches.length > 0) setSlashIndex((activeSlashIndex + 1) % matches.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (matches.length > 0) {
          setSlashIndex((activeSlashIndex - 1 + matches.length) % matches.length);
        }
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setSlash(null);
        return;
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        if (matches.length > 0) applySkill(matches[activeSlashIndex]!);
        else setSlash(null);
        return;
      }
    }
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
      <div className="chat-composer__field">
        {slash ? (
          <div
            id="chat-slash-menu"
            className="chat-slash-menu"
            role="listbox"
            aria-label="调用技能"
            data-testid="chat-slash-menu"
          >
            <p className="chat-slash-menu__hint">
              / 调用技能{slash.query ? ` · 匹配「${slash.query}」` : ' · 输入名称筛选'}
            </p>
            {matches.length === 0 ? (
              <p className="chat-slash-menu__empty">
                {skills.length === 0
                  ? '还没有技能，可在「管理资料库 → 技能」中添加'
                  : '没有匹配的技能'}
              </p>
            ) : (
              <ul className="chat-slash-menu__list">
                {matches.map((skill, index) => (
                  <li key={skill.id}>
                    <button
                      type="button"
                      role="option"
                      id={`chat-skill-option-${skill.id}`}
                      aria-selected={index === activeSlashIndex}
                      className={`chat-slash-menu__item${index === activeSlashIndex ? ' chat-slash-menu__item--active' : ''}`}
                      data-testid="chat-slash-option"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => applySkill(skill)}
                    >
                      <span className="chat-slash-menu__name">/{skill.name}</span>
                      <span className="chat-slash-menu__desc">
                        {skill.description || '未填写用途说明'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
        <textarea
          ref={inputRef}
          className="chat-composer__input"
          data-testid="chat-input"
          aria-label="向知识库提问"
          aria-expanded={slash !== null}
          aria-controls={slash ? 'chat-slash-menu' : undefined}
          placeholder={
            disabled
              ? '生成中，可先停止再继续提问'
              : '问点什么…输入 / 调用技能，Enter 发送，Shift+Enter 换行'
          }
          rows={3}
          value={value}
          disabled={disabled}
          onChange={(event) => {
            const next = event.target.value;
            setValue(next);
            detectSlash(next, event.target.selectionStart ?? next.length);
          }}
          onKeyDown={handleKeyDown}
        />
      </div>
      <div className="chat-composer__actions">
        <div className="chat-composer__tools">
          {toolbar}
          <DictationButton
            scope="chat"
            testId="chat-dictation"
            disabled={disabled}
            onText={(text) =>
              setValue((previous) => {
                const base = previous.trimEnd();
                return base ? `${base} ${text}` : text;
              })
            }
          />
          {activeSkill ? (
            <span className="chat-skill-chip" data-testid="chat-active-skill">
              技能：{activeSkill.name}
              <button
                type="button"
                className="chat-skill-chip__remove"
                aria-label={`移除技能 ${activeSkill.name}`}
                disabled={disabled}
                onClick={() => onSkillChange?.(null)}
              >
                ×
              </button>
            </span>
          ) : null}
        </div>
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
      {message.status === 'done' && (
        <button
          type="button"
          className="button button--ghost"
          data-testid="chat-speak"
          disabled={speechText.trim() === ''}
          onClick={() => toggleSpeech(speechTask, speechText)}
        >
          {speechActive ? '停止朗读' : '朗读'}
        </button>
      )}
      {speaking && speech.status !== 'idle' ? (
        <span
          className="settings-hint chat-message__speech"
          role="status"
          data-testid="chat-speech-status"
        >
          {speech.status === 'error'
            ? `朗读失败：${speech.error}。下一步：到设置 → 语音检查服务地址、语音模型与 API Key 后重试`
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
          收藏到回忆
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
  if (citations.length === 0) return null;
  return (
    <div className="chat-message__sources" aria-label="来源">
      <span className="chat-message__sources-label">来源</span>
      <div className="chat-message__citations">
        {citations.map((citation, index) => (
          <button
            key={`${citation.doc}-${citation.chunkId ?? ''}-${index}`}
            type="button"
            className="citation-doc-chip"
            aria-label={`引用 ${index + 1}：${citation.doc}`}
            title={`引用 ${index + 1}：${citation.doc}`}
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
