import type { AssistantScope } from '@services';
import { useEffect, useRef, useState } from 'react';
import { requestOpenSettings } from '../settings/settings-events';
import { useT } from '../i18n/locale-context';
import { useScopeMemories, useScopePrompts, useSkills } from './useAssistantLibrary';

export interface AssistantContextBarProps {
  scope: AssistantScope;
  promptId: string | null;
  /** 当前技能；问答界面改为输入 `/` 调用，不展示技能下拉。 */
  skillId?: string | null;
  onPrompt: (id: string | null) => void;
  onSkill?: (id: string | null) => void;
  /** 是否渲染技能下拉；写作界面保持下拉，问答界面传 false 改用 `/` 调用。 */
  showSkill?: boolean;
  /** bar：写作面板顶部的条；composer：问答输入区左下角的紧凑工具组。 */
  placement?: 'bar' | 'composer';
  disabled?: boolean;
}

/** 写作与问答共用的选择条：本次启用的提示词，以及点击打开的回忆浮窗。 */
export function AssistantContextBar({
  scope,
  promptId,
  skillId,
  onPrompt,
  onSkill,
  showSkill = true,
  placement = 'bar',
  disabled,
}: AssistantContextBarProps) {
  const t = useT();
  const [memoryOpen, setMemoryOpen] = useState(false);
  const memoryRef = useRef<HTMLDivElement | null>(null);
  const prompts = useScopePrompts(scope);
  const skills = useSkills();
  const memories = useScopeMemories(scope);
  const promptValue = prompts.some((item) => item.id === promptId) ? (promptId ?? '') : '';
  const skillValue = skills.some((item) => item.id === skillId) ? (skillId ?? '') : '';

  useEffect(() => {
    if (!memoryOpen) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!memoryRef.current?.contains(event.target as Node)) setMemoryOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setMemoryOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [memoryOpen]);

  return (
    <div
      className={`assistant-context assistant-context--${placement}`}
      data-testid={`assistant-context-${scope}`}
    >
      <label className="assistant-context__field">
        <span>{t('chat.prompt.label')}</span>
        <select
          className="input input--select"
          aria-label={t('chat.prompt.listAria')}
          data-testid="assistant-prompt-select"
          value={promptValue}
          disabled={disabled}
          onChange={(event) => onPrompt(event.target.value || null)}
        >
          <option value="">{t('chat.prompt.none')}</option>
          {prompts.map((prompt) => (
            <option key={prompt.id} value={prompt.id}>
              {prompt.name}
            </option>
          ))}
        </select>
      </label>
      {showSkill ? (
        <label className="assistant-context__field">
          <span>{t('chat.skill.label')}</span>
          <select
            className="input input--select"
            aria-label={t('chat.skill.listAria')}
            data-testid="assistant-skill-select"
            value={skillValue}
            disabled={disabled}
            onChange={(event) => onSkill?.(event.target.value || null)}
          >
            <option value="">{t('chat.skill.none')}</option>
            {skills.map((skill) => (
              <option key={skill.id} value={skill.id}>
                {skill.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="assistant-context__memory" ref={memoryRef}>
        <button
          type="button"
          className="assistant-context__memory-trigger"
          data-testid="assistant-memory-summary"
          aria-haspopup="dialog"
          aria-expanded={memoryOpen}
          onClick={() => setMemoryOpen((value) => !value)}
        >
          {t('chat.memory.count', { count: memories.length })}
        </button>
        {memoryOpen ? (
          <div
            className="assistant-context__memory-pop"
            role="dialog"
            aria-label={t('chat.memory.regionAria')}
            data-testid="assistant-memory-popover"
          >
            {memories.length === 0 ? (
              <p className="settings-hint">{t('chat.memory.empty')}</p>
            ) : (
              <ul className="assistant-context__memory-list">
                {memories.map((memory) => (
                  <li key={memory.id}>
                    <span className="assistant-context__tag">
                      {memory.source === 'auto'
                        ? t('chat.memory.sourceAuto')
                        : t('chat.memory.sourceCollected')}
                    </span>
                    {memory.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </div>
      <button
        type="button"
        className="button button--ghost"
        data-testid="assistant-manage-prompts"
        onClick={() => requestOpenSettings('prompts')}
      >
        {t('chat.headerMenu.manageLibrary')}
      </button>
    </div>
  );
}
