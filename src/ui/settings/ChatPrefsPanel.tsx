import { useT } from '../i18n/locale-context';
import type { ChatPrefsFormState } from './chat-prefs-form';
import { SettingsNumberInput } from './SettingsNumberInput';

/** 回答与生成：回答参数与高级参数直接展示；保存由所在页签的统一保存栏处理。 */
export function ChatPrefsPanel({ form: chatPrefs }: { form: ChatPrefsFormState }) {
  const t = useT();

  return (
    <div className="settings-panel" data-testid="settings-panel-chat">
      <section
        className="settings-card"
        data-testid="chat-prefs-card"
        data-search-anchor="card-chat-prefs"
      >
        <div className="settings-form-grid">
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.modeLabel')}</span>
            <select
              className="input input--select"
              aria-label={t('settings.models.chatPrefs.modeAria')}
              value={chatPrefs.draft.chatMode}
              onChange={(event) =>
                chatPrefs.setChatMode(event.target.value === 'chat' ? 'chat' : 'query')
              }
            >
              <option value="query">{t('settings.models.chatPrefs.modeQuery')}</option>
              <option value="chat">{t('settings.models.chatPrefs.modeChat')}</option>
            </select>
            <small className="settings-hint">{t('settings.models.chatPrefs.modeHint')}</small>
          </label>
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.temperatureLabel')}</span>
            <SettingsNumberInput
              min={0}
              max={2}
              step={0.1}
              ariaLabel={t('settings.models.chatPrefs.temperatureAria')}
              value={chatPrefs.draft.temperature}
              onChange={chatPrefs.setTemperature}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.maxTokensLabel')}</span>
            <SettingsNumberInput
              min={64}
              max={8192}
              step={64}
              ariaLabel={t('settings.models.chatPrefs.maxTokensAria')}
              value={chatPrefs.draft.maxTokens}
              onChange={chatPrefs.setMaxTokens}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.topKLabel')}</span>
            <SettingsNumberInput
              min={1}
              max={20}
              ariaLabel={t('settings.models.chatPrefs.topKAria')}
              value={chatPrefs.draft.topK}
              onChange={chatPrefs.setTopK}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.similarityLabel')}</span>
            <SettingsNumberInput
              min={0}
              max={1}
              step={0.05}
              ariaLabel={t('settings.models.chatPrefs.similarityAria')}
              value={chatPrefs.draft.similarityThreshold}
              onChange={chatPrefs.setSimilarityThreshold}
            />
            <small className="settings-hint">{t('settings.models.chatPrefs.similarityHint')}</small>
          </label>
        </div>
      </section>
      <section className="settings-card" data-search-anchor="card-chat-advanced">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.models.chatPrefs.advancedTitle')}</h3>
          <p className="settings-card__desc">{t('settings.models.chatPrefs.advancedDesc')}</p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.historyCharLimitLabel')}</span>
            <SettingsNumberInput
              min={100}
              max={2000}
              step={50}
              ariaLabel={t('settings.models.chatPrefs.historyCharLimitAria')}
              value={chatPrefs.draft.historyCharLimit}
              onChange={chatPrefs.setHistoryCharLimit}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.maxContextCharsLabel')}</span>
            <SettingsNumberInput
              min={500}
              max={16000}
              step={500}
              ariaLabel={t('settings.models.chatPrefs.maxContextCharsAria')}
              value={chatPrefs.draft.maxContextChars}
              onChange={chatPrefs.setMaxContextChars}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.historyTurnsLabel')}</span>
            <SettingsNumberInput
              min={2}
              max={20}
              step={1}
              ariaLabel={t('settings.models.chatPrefs.historyTurnsAria')}
              value={chatPrefs.draft.historyTurns}
              onChange={chatPrefs.setHistoryTurns}
            />
          </label>
        </div>
      </section>

      <div className="settings-inline-actions">
        <button
          type="button"
          className="button button--ghost"
          data-testid="chat-prefs-reset"
          onClick={chatPrefs.reset}
        >
          {t('settings.models.chatPrefs.reset')}
        </button>
      </div>
    </div>
  );
}
