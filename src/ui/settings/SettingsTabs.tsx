import { useRovingGroup } from './settings-keyboard';

export interface SettingsTabItem<T extends string> {
  id: T;
  label: string;
}

export interface SettingsTabsProps<T extends string> {
  tabs: readonly SettingsTabItem<T>[];
  active: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  testIdPrefix: string;
}

/** 页内分段页签：沿用 .seg 轨道与 28px 控件，aria-pressed 表达当前页签，支持方向键切换。 */
export function SettingsTabs<T extends string>({
  tabs,
  active,
  onChange,
  ariaLabel,
  testIdPrefix,
}: SettingsTabsProps<T>) {
  const { containerRef, onKeyDown } = useRovingGroup<HTMLDivElement>(
    '.seg__btn',
    tabs.length,
    (index) => {
      const next = tabs[index];
      if (next) onChange(next.id);
    },
  );
  return (
    <div
      ref={containerRef}
      className="seg settings-tabs"
      role="group"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          className="seg__btn"
          aria-pressed={active === tab.id}
          tabIndex={active === tab.id ? 0 : -1}
          data-testid={`${testIdPrefix}-${tab.id}`}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
