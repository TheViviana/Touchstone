import { useT } from '../i18n/locale-context';
import { Icon, type IconName } from '../shell/Icon';
import type { SettingsEffect } from './settings-pages';

export interface SettingsPageHeaderProps {
  icon: IconName;
  label: string;
  hint: string;
  effect: SettingsEffect;
  effectLabel: string;
  dirty: boolean;
}

/** 分区内小节的紧凑标题行：图标、标题、用途与生效/未保存提示。 */
export function SettingsPageHeader({
  icon,
  label,
  hint,
  effect,
  effectLabel,
  dirty,
}: SettingsPageHeaderProps) {
  const t = useT();
  return (
    <header className="settings-section__head">
      <span className="settings-section__icon" aria-hidden="true">
        <Icon name={icon} size={16} />
      </span>
      <div className="settings-section__head-text">
        <div className="settings-section__title-row">
          <h3 className="settings-section__title">{label}</h3>
          <span
            className={`settings-section__effect settings-effect--${effect}`}
            data-testid="settings-page-effect"
          >
            {effectLabel}
          </span>
          {dirty ? (
            <span className="settings-dirty-badge" data-testid="settings-page-dirty">
              {t('settings.dialog.unsaved')}
            </span>
          ) : null}
        </div>
        <p className="settings-section__hint">{hint}</p>
      </div>
    </header>
  );
}
