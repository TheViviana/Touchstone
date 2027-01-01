import { useRovingGroup } from './settings-keyboard';

export interface SettingsSegmentedOption<T extends string> {
  id: T;
  label: string;
  title?: string;
  disabled?: boolean;
}

export interface SettingsSegmentedProps<T extends string> {
  options: readonly SettingsSegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}

/** 胶囊分段选择：固定短选项互斥选择，保留 radiogroup/radio 语义与方向键漫游焦点。 */
export function SettingsSegmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: SettingsSegmentedProps<T>) {
  const { containerRef, onKeyDown } = useRovingGroup<HTMLDivElement>(
    '.seg__btn',
    options.length,
    (index) => {
      const next = options[index];
      if (next && !next.disabled) onChange(next.id);
    },
    true,
  );
  return (
    <div
      ref={containerRef}
      className="seg settings-segmented"
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={value === option.id}
          tabIndex={value === option.id ? 0 : -1}
          title={option.title}
          disabled={option.disabled}
          className="seg__btn"
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
