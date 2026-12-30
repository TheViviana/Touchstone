import { useEffect, useRef, useState } from 'react';
import { Icon } from '../shell/Icon';
import { useSkills } from '../assistant/useAssistantLibrary';
import { useT } from '../i18n/locale-context';
import { skillVisual } from './skill-identity';

export interface SkillPickerProps {
  /** 已选中的技能 id 列表，可多选叠加。 */
  value: string[];
  onChange(ids: string[]): void;
  disabled?: boolean;
}

/**
 * 问答输入区固定的「技能」按钮：点击在输入框上方展开主题化技能列表，
 * 点击条目选中后自动收起（再次打开可继续叠加，或点击空白/Esc 收起）；输入 `/` 的快捷唤出继续保留（CL-369）。
 */
export function SkillPicker({ value, onChange, disabled }: SkillPickerProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const skills = useSkills();
  const selectedSkills = value
    .map((id) => skills.find((skill) => skill.id === id))
    .filter((skill): skill is (typeof skills)[number] => Boolean(skill));

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // 单行说明超出可用宽度时标记 data-scroll，悬停/聚焦后横向慢速滚动展示全文（CL-364）。
  useEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    if (!root) return;
    const mark = (): void => {
      root.querySelectorAll<HTMLElement>('.skill-picker__desc').forEach((desc) => {
        const first = desc.querySelector<HTMLElement>('.skill-picker__desc-text');
        if (first)
          desc.dataset.scroll = first.scrollWidth > desc.clientWidth + 1 ? 'true' : 'false';
      });
    };
    mark();
    const frame = requestAnimationFrame(mark);
    return () => cancelAnimationFrame(frame);
  }, [open, skills]);

  function toggle(id: string): void {
    onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);
    setOpen(false);
  }

  function clear(): void {
    onChange([]);
    setOpen(false);
  }

  return (
    <div className="skill-picker" ref={rootRef}>
      <button
        type="button"
        className={`skill-picker__trigger${selectedSkills.length > 0 ? ' skill-picker__trigger--active' : ''}`}
        data-testid="chat-skill-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={
          selectedSkills.length > 0
            ? t('chat.skill.selectedAria', {
                names: selectedSkills
                  .map((skill) => skill.name)
                  .join(t('chat.skill.nameSeparator')),
              })
            : t('chat.skill.selectAria')
        }
        title={t('chat.skill.pickerTitle')}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        <Icon name="command" size={14} />
        <span className="skill-picker__trigger-label">
          {selectedSkills.length > 0
            ? t('chat.skill.labelWithCount', { count: selectedSkills.length })
            : t('chat.skill.label')}
        </span>
        <span className="skill-picker__chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <div
          className="skill-picker__menu"
          role="listbox"
          aria-label={t('chat.skill.selectAria')}
          data-testid="chat-skill-menu"
        >
          <p className="skill-picker__hint">
            {selectedSkills.length > 0
              ? t('chat.skill.hintSelected', { count: selectedSkills.length })
              : t('chat.skill.pickerTitle')}
          </p>
          <button
            type="button"
            role="option"
            aria-selected={selectedSkills.length === 0}
            className={`skill-picker__option skill-picker__option--none${selectedSkills.length === 0 ? ' skill-picker__option--active' : ''}`}
            data-testid="chat-skill-option"
            onClick={clear}
          >
            <span className="skill-picker__icon skill-picker__icon--muted" aria-hidden="true">
              <Icon name="x" size={13} />
            </span>
            <span className="skill-picker__name">{t('chat.skill.none')}</span>
            {selectedSkills.length === 0 ? (
              <span className="skill-picker__check" aria-hidden="true">
                <Icon name="check" size={11} />
              </span>
            ) : null}
          </button>
          {skills.map((skill) => {
            const selected = value.includes(skill.id);
            const visual = skillVisual(skill);
            return (
              <button
                key={skill.id}
                type="button"
                role="option"
                aria-selected={selected}
                className={`skill-picker__option skill-tone-${visual.tone}${selected ? ' skill-picker__option--active' : ''}`}
                data-testid="chat-skill-option"
                title={
                  skill.description
                    ? t('chat.skill.optionTitle', {
                        name: skill.name,
                        description: skill.description,
                      })
                    : skill.name
                }
                onClick={() => toggle(skill.id)}
              >
                <span className="skill-picker__icon" aria-hidden="true">
                  <Icon name={visual.icon} size={13} />
                </span>
                <span className="skill-picker__name">{skill.name}</span>
                {skill.source === 'builtin' ? (
                  <span className="skill-picker__badge">{t('chat.skill.builtin')}</span>
                ) : null}
                {skill.description ? (
                  <span className="skill-picker__desc">
                    <span className="skill-picker__desc-track">
                      <span className="skill-picker__desc-text">{skill.description}</span>
                      <span className="skill-picker__desc-text" aria-hidden="true">
                        {skill.description}
                      </span>
                    </span>
                  </span>
                ) : null}
                {selected ? (
                  <span className="skill-picker__check" aria-hidden="true">
                    <Icon name="check" size={11} />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
