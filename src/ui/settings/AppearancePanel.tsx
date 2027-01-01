import type { MessageKey } from '@kernel';
import { useEffect } from 'react';
import { useT } from '../i18n/locale-context';
import { SettingsColorSelect } from './SettingsColorSelect';
import { SettingsSegmented } from './SettingsSegmented';
import {
  ACCENT_PRESETS,
  SECONDARY_PRESETS,
  applyAppearance,
  setAppearancePreferences,
  useAppearancePreferences,
  type ThemePreference,
} from './preferences';

const THEMES: readonly ThemePreference[] = ['light', 'dark', 'system'];

const THEME_KEYS: Readonly<Record<ThemePreference, MessageKey>> = {
  light: 'settings.appearance.theme.light',
  dark: 'settings.appearance.theme.dark',
  system: 'settings.appearance.theme.system',
};

/** 外观与窗口：主题、材质与配色直接展示，预览条常驻下方。 */
export function AppearancePanel() {
  const t = useT();
  const prefs = useAppearancePreferences();

  useEffect(() => {
    const resolved =
      prefs.theme === 'system'
        ? typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : prefs.theme;
    applyAppearance(prefs, resolved);
  }, [prefs]);

  return (
    <div className="settings-panel" data-testid="settings-panel-appearance">
      <section className="settings-card" data-search-anchor="card-theme">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.appearance.themeTitle')}</h3>
          <p className="settings-card__desc">{t('settings.appearance.themeDesc')}</p>
        </div>
        <SettingsSegmented
          ariaLabel={t('settings.appearance.themeGroup')}
          value={prefs.theme}
          onChange={(theme) => setAppearancePreferences({ theme })}
          options={THEMES.map((id) => ({ id, label: t(THEME_KEYS[id]) }))}
        />
        <div className="settings-palette-group" data-search-anchor="card-material">
          <label className="settings-switch">
            <input
              type="checkbox"
              checked={prefs.material}
              onChange={(event) => setAppearancePreferences({ material: event.target.checked })}
            />
            <span>
              <span className="settings-switch__title">
                {t('settings.appearance.materialTitle')}
              </span>
              <span className="settings-switch__desc">{t('settings.appearance.materialDesc')}</span>
            </span>
          </label>
        </div>
      </section>

      <section className="settings-card" data-search-anchor="card-accent">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.appearance.paletteTitle')}</h3>
          <p className="settings-card__desc">{t('settings.appearance.paletteDesc')}</p>
        </div>
        <div className="settings-palette-group">
          <h4 className="settings-card__title">{t('settings.appearance.accentTitle')}</h4>
          <SettingsColorSelect
            testId="accent-select"
            ariaLabel={t('settings.appearance.accentGroup')}
            value={prefs.accent}
            onChange={(accent) => setAppearancePreferences({ accent })}
            options={ACCENT_PRESETS.map((preset) => ({
              id: preset.id,
              name: t(preset.labelKey),
              color: preset.light.accent,
            }))}
          />
        </div>
        <div
          className="settings-palette-group settings-palette-group--sub"
          data-search-anchor="card-secondary"
        >
          <h4 className="settings-card__title">{t('settings.appearance.secondaryTitle')}</h4>
          <SettingsColorSelect
            testId="secondary-select"
            ariaLabel={t('settings.appearance.secondaryGroup')}
            value={prefs.secondary}
            onChange={(secondary) => setAppearancePreferences({ secondary })}
            options={SECONDARY_PRESETS.map((preset) => ({
              id: preset.id,
              name: t(preset.labelKey),
              color: preset.light,
            }))}
          />
        </div>
      </section>
      <section
        className="settings-card settings-preview-bar"
        data-search-anchor="card-preview"
        aria-label={t('settings.appearance.previewAria')}
      >
        <span className="settings-hint">{t('settings.appearance.previewAria')}</span>
        <button type="button" className="button button--accent" tabIndex={-1}>
          {t('settings.appearance.previewPrimary')}
        </button>
        <span className="settings-preview__link">{t('settings.appearance.previewLink')}</span>
        <span className="settings-preview__tag">{t('settings.appearance.previewTag')}</span>
      </section>
    </div>
  );
}
