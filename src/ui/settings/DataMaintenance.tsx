import { useState } from 'react';
import { useT } from '../i18n/locale-context';
import { clearOnboardingPref } from './prefs';
import { requestOnboardingRestart } from './settings-events';

export interface DataMaintenanceProps {
  /** 清空全部对话会话与分组；未注入（预览/单独测试）时只提示。 */
  onClearChats?: () => void;
}

/** 数据维护：清空对话历史与重新打开首次引导（位于「诊断与维护 › 数据与备份」）。 */
export function DataMaintenance({ onClearChats }: DataMaintenanceProps) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState('');
  const [restartMessage, setRestartMessage] = useState('');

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
    <section className="settings-card" data-search-anchor="card-maintenance">
      <div className="settings-card__head">
        <h3 className="settings-card__title">{t('settings.general.maintenanceTitle')}</h3>
        <p className="settings-card__desc">{t('settings.general.maintenanceDesc')}</p>
      </div>
      <div className="settings-card__head settings-card__head--sub">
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
          {confirming ? t('settings.general.confirmClearChats') : t('settings.general.clearChats')}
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
        {message ? (
          <span className="settings-hint" role="status">
            {message}
          </span>
        ) : null}
      </div>

      <div className="settings-card__head settings-card__head--sub">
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
  );
}
