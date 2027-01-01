import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../shell/Icon';

export interface SettingsColorOption<T extends string> {
  id: T;
  name: string;
  color: string;
}

export interface SettingsColorSelectProps<T extends string> {
  value: T;
  options: readonly SettingsColorOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  testId: string;
}

/** 配色下拉：触发器与选项都展示色彩图标 + 颜色名称，支持键盘方向键、Esc 与点击外部关闭。 */
export function SettingsColorSelect<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  testId,
}: SettingsColorSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listId = useId();
  const selected = options.find((option) => option.id === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  useEffect(() => {
    if (open) optionRefs.current[activeIndex]?.focus();
  }, [activeIndex, open]);

  function openMenu(): void {
    const index = Math.max(
      0,
      options.findIndex((option) => option.id === value),
    );
    setActiveIndex(index);
    setOpen(true);
  }

  function select(option: SettingsColorOption<T>): void {
    onChange(option.id);
    setOpen(false);
  }

  function onTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>): void {
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openMenu();
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  }

  function onOptionKeyDown(index: number, event: React.KeyboardEvent<HTMLButtonElement>): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      rootRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = (index + step + options.length) % options.length;
      setActiveIndex(next);
      optionRefs.current[next]?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  }

  return (
    <div className="settings-color-select" ref={rootRef}>
      <button
        type="button"
        className="input settings-color-select__trigger"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        data-testid={testId}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onTriggerKeyDown}
      >
        <span
          className="settings-color-select__dot"
          style={{ background: selected?.color }}
          aria-hidden="true"
        />
        <span className="settings-color-select__value">{selected?.name}</span>
        <Icon name="chevron-down" size={14} />
      </button>
      {open ? (
        <ul
          id={listId}
          className="settings-color-select__menu"
          role="listbox"
          aria-label={ariaLabel}
        >
          {options.map((option, index) => {
            const isSelected = option.id === value;
            return (
              <li key={option.id} role="none">
                <button
                  ref={(node) => {
                    optionRefs.current[index] = node;
                  }}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className="settings-color-select__option"
                  data-testid={`${testId}-option-${option.id}`}
                  data-active={index === activeIndex}
                  onClick={() => select(option)}
                  onKeyDown={(event) => onOptionKeyDown(index, event)}
                >
                  <span
                    className="settings-color-select__dot"
                    style={{ background: option.color }}
                    aria-hidden="true"
                  />
                  <span className="settings-color-select__value">{option.name}</span>
                  {isSelected ? <Icon name="check" size={14} /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
