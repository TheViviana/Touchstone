import { LOCALES, LOCALE_LABELS } from '@kernel';
import { defaultGreeting, formatGreeting } from '@services';
import { useState } from 'react';
import { useServices } from '../shell/services-context';
import { useLocale, useSetLocale, useT } from '../i18n/locale-context';
import { useUserProfile } from '../assistant/useAssistantLibrary';
import { clearOnboardingPref } from './prefs';
import { requestOnboardingRestart } from './settings-events';

export interface GeneralPanelProps {
  /** 清空全部对话会话与分组；未注入（预览/单独测试）时只提示。 */
  onClearChats?: () => void;
}

/** 通用与个性化：界面语言、用户名、问候语（对齐 AnythingLLM「您的名字」）与清空对话历史。 */
export function GeneralPanel({ onClearChats }: GeneralPanelProps) {
  const t = useT();
  const locale = useLocale();
  const setLocale = useSetLocale();
  const { profileStore } = useServices().assistant;
  const profile = useUserProfile();
  const [name, setName] = useState(profile.name);
  const [greeting, setGreeting] = useState(profile.greeting);
  const [message, setMessage] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [restartMessage, setRestartMessage] = useState('');
  const dirty = name.trim() !== profile.name || greeting.trim() !== profile.greeting;
  const preview = formatGreeting({ name: name.trim(), greeting: greeting.trim() }, locale);

  function save(): void {
    profileStore.save({ name, greeting });
    setMessage(t('settings.general.savedMessage'));
  }

  function clearChats(): void {
    if (!confirming) {
      setConfirming(true);
      setMessage('');
      return;
    }
    if (onClearChats) {
      onClearChats();
      setMessage(t('settings.general.clearedMessage'));
    } else {
      setMessage(t('settings.general.noChatsMessage'));
    }
    setConfirming(false);
  }

  return (
    <div className="settings-panel" data-testid="settings-panel-general">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.general.languageTitle')}</h3>
          <p className="settings-card__desc">{t('settings.general.languageDesc')}</p>
        </div>
        <div className="settings-inline-actions">
          <div
            className="seg"
            role="group"
            aria-label={t('settings.general.languageGroup')}
            data-testid="general-locale-group"
          >
            {LOCALES.map((id) => (
              <button
                key={id}
                type="button"
                className="seg__btn"
                aria-pressed={locale === id}
                data-testid={`general-locale-${id}`}
                onClick={() => setLocale(id)}
              >
                {LOCALE_LABELS[id]}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.general.profileTitle')}</h3>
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
              placeholder={defaultGreeting(locale)}
              value={greeting}
              onChange={(event) => {
                setGreeting(event.target.value);
                setMessage('');
              }}
            />
          </label>
        </div>
        <div className="settings-preview" data-testid="general-greeting-preview">
          <span className="settings-hint">{t('settings.general.greetingPreview')}</span>
          <p className="empty-welcome">{preview}</p>
        </div>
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

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.general.chatsTitle')}</h3>
          <p className="settings-card__desc">{t('settings.general.chatsDesc')}</p>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className={`button ${confirming ? 'button--danger' : 'button--ghost'}`}
            data-testid="general-clear-chats"
            onClick={clearChats}
          >
            {confirming
              ? t('settings.general.confirmClearChats')
              : t('settings.general.clearChats')}
          </button>
          {confirming ? (
            <button
              type="button"
              className="button button--ghost"
              onClick={() => setConfirming(false)}
            >
              {t('settings.general.cancel')}
            </button>
          ) : null}
          <span className="settings-hint">{t('settings.general.clearChatsHint')}</span>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.general.onboardingTitle')}</h3>
          <p className="settings-card__desc">{t('settings.general.onboardingDesc')}</p>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="general-restart-onboarding"
            onClick={() => {
              clearOnboardingPref();
              requestOnboardingRestart();
              setRestartMessage(t('settings.general.restartMessage'));
            }}
          >
            {t('settings.general.restartOnboarding')}
          </button>
          {restartMessage ? (
            <span className="settings-hint" role="status" data-testid="general-restart-message">
              {restartMessage}
            </span>
          ) : null}
        </div>
      </section>
    </div>
  );
}
