import type { MessageKey } from '@kernel';
import { useEffect } from 'react';
import { useT } from '../i18n/locale-context';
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

/** 外观与窗口：主题、主色/辅助色预设与液态玻璃材质，改动立即生效并写入本地偏好。 */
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
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.appearance.themeTitle')}</h3>
          <p className="settings-card__desc">{t('settings.appearance.themeDesc')}</p>
        </div>
        <div
          className="settings-choice-row"
          role="radiogroup"
          aria-label={t('settings.appearance.themeGroup')}
        >
          {THEMES.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={prefs.theme === id}
              className="settings-choice"
              onClick={() => setAppearancePreferences({ theme: id })}
            >
              {t(THEME_KEYS[id])}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.appearance.accentTitle')}</h3>
          <p className="settings-card__desc">{t('settings.appearance.accentDesc')}</p>
        </div>
        <div
          className="settings-swatches"
          role="radiogroup"
          aria-label={t('settings.appearance.accentGroup')}
        >
          {ACCENT_PRESETS.map((preset) => {
            const name = t(preset.labelKey);
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={prefs.accent === preset.id}
                aria-label={t('settings.appearance.accentAria', { name })}
                className="settings-swatch"
                onClick={() => setAppearancePreferences({ accent: preset.id })}
              >
                <span
                  className="settings-swatch__dot"
                  style={{ background: preset.light.accent }}
                  aria-hidden="true"
                />
                <span className="settings-swatch__label">{name}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.appearance.secondaryTitle')}</h3>
          <p className="settings-card__desc">{t('settings.appearance.secondaryDesc')}</p>
        </div>
        <div
          className="settings-swatches"
          role="radiogroup"
          aria-label={t('settings.appearance.secondaryGroup')}
        >
          {SECONDARY_PRESETS.map((preset) => {
            const name = t(preset.labelKey);
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={prefs.secondary === preset.id}
                aria-label={t('settings.appearance.secondaryAria', { name })}
                className="settings-swatch"
                onClick={() => setAppearancePreferences({ secondary: preset.id })}
              >
                <span
                  className="settings-swatch__dot"
                  style={{ background: preset.light }}
                  aria-hidden="true"
                />
                <span className="settings-swatch__label">{name}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="settings-card">
        <label className="settings-switch">
          <input
            type="checkbox"
            checked={prefs.material}
            onChange={(event) => setAppearancePreferences({ material: event.target.checked })}
          />
          <span>
            <span className="settings-switch__title">{t('settings.appearance.materialTitle')}</span>
            <span className="settings-switch__desc">{t('settings.appearance.materialDesc')}</span>
          </span>
        </label>
      </section>

      <section
        className="settings-card settings-preview"
        aria-label={t('settings.appearance.previewAria')}
      >
        <button type="button" className="button button--accent" tabIndex={-1}>
          {t('settings.appearance.previewPrimary')}
        </button>
        <span className="settings-preview__link">{t('settings.appearance.previewLink')}</span>
        <span className="settings-preview__tag">{t('settings.appearance.previewTag')}</span>
      </section>
    </div>
  );
}
