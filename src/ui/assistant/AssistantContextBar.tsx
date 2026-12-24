import type { AssistantScope } from '@services';
import { useEffect, useRef, useState } from 'react';
import { requestOpenSettings } from '../settings/settings-events';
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
        <span>提示词</span>
        <select
          className="input input--select"
          aria-label="本次使用的提示词"
          data-testid="assistant-prompt-select"
          value={promptValue}
          disabled={disabled}
          onChange={(event) => onPrompt(event.target.value || null)}
        >
          <option value="">不使用提示词</option>
          {prompts.map((prompt) => (
            <option key={prompt.id} value={prompt.id}>
              {prompt.name}
            </option>
          ))}
        </select>
      </label>
      {showSkill ? (
        <label className="assistant-context__field">
          <span>技能</span>
          <select
            className="input input--select"
            aria-label="本次使用的技能"
            data-testid="assistant-skill-select"
            value={skillValue}
            disabled={disabled}
            onChange={(event) => onSkill?.(event.target.value || null)}
          >
            <option value="">不使用技能</option>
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
          回忆 {memories.length} 条
        </button>
        {memoryOpen ? (
          <div
            className="assistant-context__memory-pop"
            role="dialog"
            aria-label="本次对话回忆"
            data-testid="assistant-memory-popover"
          >
            {memories.length === 0 ? (
              <p className="settings-hint">暂无回忆；使用界面后会自动生成，也可在设置里收集。</p>
            ) : (
              <ul className="assistant-context__memory-list">
                {memories.map((memory) => (
                  <li key={memory.id}>
                    <span className="assistant-context__tag">
                      {memory.source === 'auto' ? '自动' : '收集'}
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
        管理资料库
      </button>
    </div>
  );
}
