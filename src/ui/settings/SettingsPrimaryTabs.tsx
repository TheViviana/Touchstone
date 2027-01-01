import { useT } from '../i18n/locale-context';
import { Icon, type IconName } from '../shell/Icon';
import type { SettingsTabId } from './settings-pages';
import { useRovingGroup } from './settings-keyboard';

export interface SettingsPrimaryTabItem {
  id: SettingsTabId;
  label: string;
  icon: IconName;
  dirty: boolean;
}

export interface SettingsPrimaryTabsProps {
  tabs: readonly SettingsPrimaryTabItem[];
  activeId: SettingsTabId;
  onSelect: (tabId: SettingsTabId) => void;
  ariaLabel: string;
}

/** 一级分区页签：6 个分区一屏并排，点击或方向键直接切换分区。 */
export function SettingsPrimaryTabs({
  tabs,
  activeId,
  onSelect,
  ariaLabel,
}: SettingsPrimaryTabsProps) {
  const t = useT();
  const { containerRef, onKeyDown } = useRovingGroup<HTMLElement>(
    '.settings-primary-tabs__tab',
    tabs.length,
    (index) => {
      const next = tabs[index];
      if (next) onSelect(next.id);
    },
  );

  return (
    <nav
      ref={containerRef}
      className="settings-primary-tabs"
      aria-label={ariaLabel}
      data-testid="settings-tabs"
      onKeyDown={onKeyDown}
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            className="settings-primary-tabs__tab"
            aria-current={active ? 'page' : undefined}
            aria-label={tab.dirty ? `${tab.label} · ${t('settings.dialog.unsaved')}` : undefined}
            data-testid={`settings-tab-${tab.id}`}
            data-dirty={tab.dirty ? 'true' : undefined}
            title={tab.label}
            onClick={() => onSelect(tab.id)}
          >
            <Icon name={tab.icon} size={15} />
            <span className="settings-primary-tabs__label">{tab.label}</span>
            {tab.dirty ? (
              <span className="settings-primary-tabs__dirty" aria-hidden="true" />
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}
