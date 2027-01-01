import { LOCALES, LOCALE_LABELS } from '@kernel';
import { formatGreeting } from '@services';
import { useState } from 'react';
import { useServices } from '../shell/services-context';
import { useLocale, useSetLocale, useT } from '../i18n/locale-context';
import { useUserProfile } from '../assistant/useAssistantLibrary';
import { useRovingGroup } from './settings-keyboard';
import { SettingsEffectBadge } from './SettingsEffectBadge';
import { useDraftState, useSettingsDirty } from './SettingsDrafts';

/** 语言与个人资料：语言、名字与问候语表单直接展示，问候预览紧贴输入项下方。 */
export function GeneralPanel() {
  const t = useT();
  const locale = useLocale();
  const setLocale = useSetLocale();
  const { profileStore } = useServices().assistant;
  const profile = useUserProfile();
  const [name, setName] = useDraftState('settings.general.name', () => profile.name);
  const [greeting, setGreeting] = useDraftState(
    'settings.general.greeting',
    () => profile.greeting,
  );
  const [message, setMessage] = useState('');
  const dirty = name.trim() !== profile.name || greeting.trim() !== profile.greeting;
  const preview = formatGreeting({ name: name.trim(), greeting: greeting.trim() }, locale);
  useSettingsDirty('language', dirty);
  const localeKeys = useRovingGroup<HTMLDivElement>(
    '.seg__btn',
    LOCALES.length,
    (index) => {
      const id = LOCALES[index];
      if (id) setLocale(id);
    },
    true,
  );

  function save(): void {
    profileStore.save({ name, greeting });
    setMessage(t('settings.general.savedMessage'));
  }

  return (
    <div className="settings-panel" data-testid="settings-panel-language">
      <section className="settings-card" data-search-anchor="card-language">
        <div className="settings-card__head">
          <div className="settings-card__title-row">
            <h3 className="settings-card__title">{t('settings.general.languageTitle')}</h3>
            <SettingsEffectBadge effect="instant" />
          </div>
          <p className="settings-card__desc">{t('settings.general.languageDesc')}</p>
        </div>
        <div className="settings-inline-actions">
          <div
            ref={localeKeys.containerRef}
            className="seg"
            role="group"
            aria-label={t('settings.general.languageGroup')}
            data-testid="general-locale-group"
            onKeyDown={localeKeys.onKeyDown}
          >
            {LOCALES.map((id) => (
              <button
                key={id}
                type="button"
                className="seg__btn"
                aria-pressed={locale === id}
                tabIndex={locale === id ? 0 : -1}
                data-testid={`general-locale-${id}`}
                onClick={() => setLocale(id)}
              >
                {LOCALE_LABELS[id]}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="settings-card" data-search-anchor="card-profile">
        <div className="settings-card__head">
          <div className="settings-card__title-row">
            <h3 className="settings-card__title">{t('settings.general.profileTitle')}</h3>
            <SettingsEffectBadge effect="save" />
          </div>
          <p className="settings-card__desc">{t('settings.general.profileDesc')}</p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field">
            <span>{t('settings.general.nameLabel')}</span>
            <input
              className="input"
              aria-label={t('settings.general.nameLabel')}
              data-testid="general-profile-name"
              maxLength={40}
              placeholder={t('settings.general.namePlaceholder')}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setMessage('');
              }}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.general.greetingLabel')}</span>
            <input
              className="input"
              aria-label={t('settings.general.greetingAriaLabel')}
              data-testid="general-greeting"
              maxLength={200}
              placeholder={t('settings.general.greetingPlaceholder')}
              value={greeting}
              onChange={(event) => {
                setGreeting(event.target.value);
                setMessage('');
              }}
            />
          </label>
        </div>
        <p className="settings-profile-preview" data-testid="general-greeting-preview">
          <span className="settings-hint">{t('settings.general.greetingPreview')}</span>
          <span className="empty-welcome">{preview}</span>
        </p>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--accent"
            data-testid="general-profile-save"
            disabled={!dirty}
            onClick={save}
          >
            {t('settings.general.saveProfile')}
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="general-profile-reset"
            disabled={!dirty}
            onClick={() => {
              setName(profile.name);
              setGreeting(profile.greeting);
              setMessage('');
            }}
          >
            {t('settings.general.reset')}
          </button>
          {message ? (
            <span className="settings-hint" role="status">
              {message}
            </span>
          ) : null}
        </div>
      </section>
    </div>
  );
}
