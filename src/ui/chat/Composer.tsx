import type { AskCitation, ChatMessage, SkillItem } from '@services';
import { stripModelProtocolXml } from './protocol-xml';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ClipboardEvent as ReactClipboardEvent,
  FormEvent,
  KeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from 'react';
import { Icon } from '../shell/Icon';
import { useSkills } from '../assistant/useAssistantLibrary';
import { useSpeechSnapshot } from '../speech/useSpeech';
import { toggleSpeech } from '../speech/speech-runtime';
import { DictationButton } from '../dictation/DictationButton';
import { skillVisual } from './skill-identity';
import {
  appendPlainText,
  bindSlashDismiss,
  clearEditor,
  currentRangeIn,
  deleteAdjacentToken,
  deleteBeforeCaret,
  getTextBeforeCaret,
  insertLineBreakAtCaret,
  insertPlainTextAtCaret,
  insertSkillToken,
  normalizeCaretFromPointer,
  readEditorSkillIds,
  ensureCaretOutsideToken,
  readEditorText,
  removeTokenById,
} from './composer-editor';
import type { ComposerSkillToken } from './composer-editor';

export interface ComposerProps {
  disabled: boolean;
  onSend(question: string, skillIds?: string[]): void;
  /** 当前生效的技能 id 列表（可多选叠加）；为空时仅靠输入 `/` 临时调用。 */
  skillIds: string[];
  onSkillChange?: (ids: string[]) => void;
  /** 输入区底部左侧的工具组（问答界面的固定技能按钮）。 */
  toolbar?: ReactNode;
  /** 输入区底部右侧的控件组（问答界面的模型选择器）。 */
  controls?: ReactNode;
}

/** 输入框高度（像素）：默认三行左右，拖右下角按 0.5 倍指针位移调整，避免原生拖拽过快。 */
const INPUT_MIN_HEIGHT = 56;
const INPUT_MAX_HEIGHT = 320;
const INPUT_DEFAULT_HEIGHT = 84;
const RESIZE_SPEED = 0.5;
const RESIZE_KEY_STEP = 8;

function clampHeight(value: number): number {
  return Math.min(INPUT_MAX_HEIGHT, Math.max(INPUT_MIN_HEIGHT, Math.round(value)));
}

interface SlashToken {
  /** 当前 `/` 后输入的关键词。 */
  query: string;
}

/** 输入区：Enter 发送，Shift+Enter 换行；输入 `/` 自动识别并唤出技能调用菜单。 */
export function Composer({
  disabled,
  onSend,
  skillIds,
  onSkillChange,
  toolbar,
  controls,
}: ComposerProps) {
  const skills = useSkills();
  const [value, setValue] = useState('');
  const [slash, setSlash] = useState<SlashToken | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [inputHeight, setInputHeight] = useState(INPUT_DEFAULT_HEIGHT);
  const editorRef = useRef<HTMLDivElement>(null);
  const slashMenuRef = useRef<HTMLDivElement>(null);
  const iconTemplatesRef = useRef<HTMLSpanElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const skillIdsRef = useRef(skillIds);
  skillIdsRef.current = skillIds;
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

  // 斜杠技能菜单：点击菜单与输入框以外任意处、或按 Esc 自动收起，不常驻遮挡界面。
  useEffect(() => {
    if (!slash) return;
    return bindSlashDismiss(editorRef.current, slashMenuRef.current, () => setSlash(null));
  }, [slash]);

  function saveSelection(): void {
    const editor = editorRef.current;
    if (!editor) return;
    ensureCaretOutsideToken(editor);
    const range = currentRangeIn(editor);
    if (range) savedRangeRef.current = range;
  }

  function handleEditorMouseUp(event: ReactMouseEvent<HTMLDivElement>): void {
    const editor = editorRef.current;
    if (!editor) return;
    normalizeCaretFromPointer(editor, event.clientX);
    saveSelection();
  }

  function iconTemplateFor(id: string): Element | null {
    const root = iconTemplatesRef.current;
    if (!root) return null;
    for (const child of Array.from(root.children)) {
      if ((child as HTMLElement).dataset.chatSkillIcon === id) {
        return child.querySelector('svg');
      }
    }
    return null;
  }

  function tokenData(skill: SkillItem): ComposerSkillToken {
    return { id: skill.id, name: skill.name, tone: skillVisual(skill).tone };
  }

  function syncSkillsFromDom(editor: HTMLElement): void {
    const ids = readEditorSkillIds(editor);
    if (ids.join('\u0000') !== skillIdsRef.current.join('\u0000')) onSkillChange?.(ids);
  }

  // 外部（固定「技能」按钮 / 斜杠菜单）增删 skillIds 时，把它们同步为输入框里的行内 token。
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    let changed = false;
    for (const id of readEditorSkillIds(editor)) {
      if (!skillIds.includes(id)) {
        removeTokenById(editor, id);
        changed = true;
      }
    }
    let cursor =
      savedRangeRef.current && editor.contains(savedRangeRef.current.startContainer)
        ? savedRangeRef.current.cloneRange()
        : null;
    for (const id of skillIds) {
      const skill = skills.find((item) => item.id === id);
      if (!skill) continue;
      const result = insertSkillToken(editor, tokenData(skill), iconTemplateFor(id), cursor);
      cursor = result.range;
      changed = true;
    }
    if (!changed) return;
    savedRangeRef.current = cursor;
    setValue(readEditorText(editor));
    // 仅由 props 驱动同步，不回传 onSkillChange，避免循环。
  }, [skillIds, skills]);

  function detectSlash(before: string): void {
    const match = /\/([^\s/]*)$/.exec(before);
    if (!match) {
      setSlash(null);
      return;
    }
    setSlash({ query: match[1] ?? '' });
    setSlashIndex(0);
  }

  function handleInput(): void {
    const editor = editorRef.current;
    if (!editor) return;
    setValue(readEditorText(editor));
    detectSlash(getTextBeforeCaret(editor));
    syncSkillsFromDom(editor);
    saveSelection();
  }

  function handlePaste(event: ReactClipboardEvent<HTMLDivElement>): void {
    const editor = editorRef.current;
    if (!editor) return;
    event.preventDefault();
    const text = event.clipboardData.getData('text/plain');
    if (!text) return;
    insertPlainTextAtCaret(editor, text);
    setValue(readEditorText(editor));
    detectSlash(getTextBeforeCaret(editor));
    saveSelection();
  }

  function applySkill(skill: SkillItem): void {
    const editor = editorRef.current;
    if (!editor || !slash) return;
    deleteBeforeCaret(editor, slash.query.length + 1);
    const result = insertSkillToken(editor, tokenData(skill), iconTemplateFor(skill.id));
    savedRangeRef.current = result.range;
    setValue(readEditorText(editor));
    syncSkillsFromDom(editor);
    // 选中一个技能后菜单立即收起；需要叠加时再次输入 `/` 或重新打开技能列表。
    setSlash(null);
    setSlashIndex(0);
  }

  /** 直接输入 `/技能名 问题` 时，在发送前自动拆出技能名并作为本次技能。 */
  function parseLeadingSkill(
    text: string,
  ): { question: string; skillId: string; skill: SkillItem } | null {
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
    const editor = editorRef.current;
    const raw = editor ? readEditorText(editor) : value;
    const trimmed = raw.trim();
    if (trimmed.length === 0 || disabled) return;
    const leading = parseLeadingSkill(trimmed);
    const question = leading ? leading.question : trimmed;
    const currentIds = editor ? readEditorSkillIds(editor) : skillIds;
    const ids =
      leading && !currentIds.includes(leading.skillId)
        ? [...currentIds, leading.skillId]
        : currentIds;
    if (ids.length > 0) onSend(question, ids);
    else onSend(question);
    // 技能已随消息发出并内联记录在用户消息中，发送后清空编辑器与技能 token。
    if (editor) clearEditor(editor);
    if (ids.length > 0) onSkillChange?.([]);
    savedRangeRef.current = null;
    setValue('');
    setSlash(null);
  }

  function syncAfterKeyEdit(editor: HTMLElement): void {
    setValue(readEditorText(editor));
    syncSkillsFromDom(editor);
    saveSelection();
  }

  /** 自定义高度拖拽：按 0.5 倍位移换算，明显慢于浏览器原生 textarea 拉伸。 */
  function beginResize(event: ReactPointerEvent<HTMLSpanElement>): void {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = inputHeight;
    const onMove = (move: PointerEvent): void => {
      setInputHeight(clampHeight(startHeight + (move.clientY - startY) * RESIZE_SPEED));
    };
    const finish = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  }

  function handleResizeKeyDown(event: KeyboardEvent<HTMLSpanElement>): void {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const delta = event.key === 'ArrowUp' ? -RESIZE_KEY_STEP : RESIZE_KEY_STEP;
    setInputHeight((current) => clampHeight(current + delta));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const editor = editorRef.current;
    // 兜底：选区落在 token 内部时先移到 token 后，否则 WebKit 会丢弃后续按键/输入法组合。
    if (editor) ensureCaretOutsideToken(editor);
    // 输入法组合期间不要拦截 Enter / Backspace / 方向键。
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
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
    if (event.key === 'Enter') {
      event.preventDefault();
      if (event.shiftKey) {
        if (!editor) return;
        insertLineBreakAtCaret(editor);
        setSlash(null);
        syncAfterKeyEdit(editor);
      } else {
        submit();
      }
      return;
    }
    if ((event.key === 'Backspace' || event.key === 'Delete') && editor) {
      const direction = event.key === 'Backspace' ? 'back' : 'forward';
      if (deleteAdjacentToken(editor, direction)) {
        event.preventDefault();
        setSlash(null);
        syncAfterKeyEdit(editor);
      }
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
            ref={slashMenuRef}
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
              <p className="chat-slash-menu__empty">没有匹配的技能</p>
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
        <span
          ref={iconTemplatesRef}
          className="chat-composer__icon-templates"
          hidden
          aria-hidden="true"
        >
          {skills.map((skill) => (
            <i key={skill.id} data-chat-skill-icon={skill.id}>
              <Icon name={skillVisual(skill).icon} size={14} />
            </i>
          ))}
        </span>
        <div
          ref={editorRef}
          className="chat-composer__input"
          data-testid="chat-input"
          role="textbox"
          aria-label="向知识库提问"
          aria-multiline="true"
          aria-expanded={slash !== null}
          aria-controls={slash ? 'chat-slash-menu' : undefined}
          aria-disabled={disabled}
          data-placeholder={
            disabled
              ? '生成中，可先停止再继续提问'
              : '问点什么…输入 / 调用技能，Enter 发送，Shift+Enter 换行'
          }
          data-empty={value.length === 0 ? 'true' : 'false'}
          contentEditable={!disabled}
          suppressContentEditableWarning
          style={{ height: inputHeight }}
          onInput={handleInput}
          onKeyDown={handleKeyDown}
          onKeyUp={saveSelection}
          onMouseUp={handleEditorMouseUp}
          onFocus={saveSelection}
          onBlur={saveSelection}
          onPaste={handlePaste}
        />
      </div>
      <div className="chat-composer__actions">
        <div className="chat-composer__tools">{toolbar}</div>
        <div className="chat-composer__controls">
          {controls}
          <DictationButton
            scope="chat"
            testId="chat-dictation"
            disabled={disabled}
            onText={(text) => {
              const editor = editorRef.current;
              if (!editor) return;
              appendPlainText(editor, text);
              setValue(readEditorText(editor));
              saveSelection();
            }}
          />
          <button
            type="submit"
            className="chat-composer__send"
            data-testid="chat-send"
            aria-label="发送"
            title="发送"
            disabled={disabled || value.trim().length === 0}
          >
            <Icon name="send" />
          </button>
        </div>
      </div>
      <span
        className="chat-composer__resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label="调整输入框高度"
        aria-valuemin={INPUT_MIN_HEIGHT}
        aria-valuemax={INPUT_MAX_HEIGHT}
        aria-valuenow={inputHeight}
        title="拖动调整输入框高度"
        tabIndex={0}
        data-testid="chat-composer-resize"
        onPointerDown={beginResize}
        onKeyDown={handleResizeKeyDown}
      />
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
