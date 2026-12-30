import { filterTranscribeModels } from '@kernel';
import type { SettingsService, SttService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { keyStatusLabel, useSecretKey } from './useSecretKey';
import type { ConfigFormState } from './useConfigForm';

export interface SttSectionProps {
  settings?: SettingsService;
  stt?: SttService;
  config: ConfigFormState;
}

/** 语音输入（语音转文字）：OpenAI 兼容 /v1/audio/transcriptions，自动发现 whisper/transcribe/asr 模型。 */
export function SttSection({ settings, stt, config }: SttSectionProps) {
  const t = useT();
  const locale = useLocale();
  const key = useSecretKey(settings, 'stt');
  const values = config.values;
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<ErrorDisplay | null>(null);
  const [notice, setNotice] = useState('');

  const discover = useCallback(async () => {
    if (!stt) return;
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      const list = await stt.listModels();
      setModels(list);
      const filtered = filterTranscribeModels(list);
      setMessage(
        filtered.length > 0
          ? t('settings.speech.sttDiscoverFound', {
              count: filtered.length,
              total: list.length,
            })
          : t('settings.speech.sttDiscoverNone', { count: list.length }),
      );
    } catch (cause) {
      setModels([]);
      setError(errorDisplay(cause, t, 'settings.speech.sttDiscoverFailed', locale));
    } finally {
      setBusy(false);
    }
  }, [stt, t, locale]);

  useEffect(() => {
    void discover();
  }, [discover]);

  async function probeConnection(): Promise<void> {
    if (!stt || busy) return;
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const result = await stt.probe();
      setNotice(t('settings.speech.sttProbeOk', { model: result.model }));
    } catch (cause) {
      setError(errorDisplay(cause, t, 'settings.speech.sttProbeFailed', locale));
    } finally {
      setBusy(false);
    }
  }

  if (!values) return null;
  const transcribeModels = filterTranscribeModels(models);
  const selectable =
    values.sttModel && !transcribeModels.includes(values.sttModel)
      ? [values.sttModel, ...transcribeModels]
      : transcribeModels;

  return (
    <>
      <section className="settings-card" data-testid="stt-section">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.speech.sttTitle')}</h3>
          <p className="settings-card__desc">{t('settings.speech.sttDesc')}</p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field settings-field--wide">
            <span>{t('settings.speech.sttUrlLabel')}</span>
            <input
              className="input"
              aria-label={t('settings.speech.sttUrlAria')}
              data-testid="stt-url"
              placeholder={values.ttsUrl || values.llmUrl || t('settings.speech.sttUrlPlaceholder')}
              value={values.sttUrl}
              onChange={(event) => config.update({ sttUrl: event.target.value })}
            />
          </label>
          <label className="settings-field settings-field--wide">
            <span>{t('settings.speech.sttModelLabel')}</span>
            <select
              className="input input--select"
              aria-label={t('settings.speech.sttModelAria')}
              data-testid="stt-model"
              value={values.sttModel}
              onChange={(event) => config.update({ sttModel: event.target.value })}
            >
              <option value="">{t('settings.speech.sttModelAuto')}</option>
              {selectable.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="stt-redetect"
            disabled={!stt || busy}
            onClick={() => void discover()}
          >
            {t('settings.speech.sttRedetect')}
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="stt-probe"
            disabled={!stt || busy}
            onClick={() => void probeConnection()}
          >
            {t('settings.speech.sttProbe')}
          </button>
          <button
            type="button"
            className="button button--accent"
            data-testid="stt-save"
            disabled={config.saving}
            onClick={() => {
              setError(null);
              void config.save();
            }}
          >
            {config.saving ? t('settings.speech.sttSaving') : t('settings.speech.sttSaveConfig')}
          </button>
        </div>
        {message ? (
          <p className="settings-hint settings-message" role="status">
            {message}
          </p>
        ) : null}
        {notice ? (
          <p
            className="settings-hint settings-message"
            data-testid="stt-probe-result"
            role="status"
          >
            {notice}
          </p>
        ) : null}
        {config.message ? <p className="settings-hint settings-message">{config.message}</p> : null}
        {error || config.error ? (
          <ErrorBanner
            message={error ? error.message : config.error}
            code={error ? error.code : config.errorCode}
            detail={error ? error.detail : config.errorDetail}
          />
        ) : null}
        <p className="settings-hint">{t('settings.speech.sttHint')}</p>
      </section>
      {settings ? (
        <div className="settings-key-block">
          <p className="settings-key-status" data-testid="stt-key-status">
            {t('settings.speech.sttKeyStatus', { status: keyStatusLabel(key.status, t) })}
          </p>
          <form
            className="settings-key-form"
            onSubmit={(event) => {
              event.preventDefault();
              void key.save();
            }}
          >
            <input
              className="input"
              type="password"
              aria-label={t('settings.speech.sttKeyAria')}
              autoComplete="off"
              spellCheck={false}
              placeholder={t('settings.speech.sttKeyPlaceholder')}
              value={key.draft}
              disabled={key.busy}
              onChange={(event) => key.setDraft(event.target.value)}
            />
            <div className="settings-key-actions">
              <button
                type="submit"
                className="button button--ghost"
                disabled={key.busy || key.draft.trim() === ''}
              >
                {t('common.save')}
              </button>
              <button
                type="button"
                className="button button--ghost"
                disabled={key.busy || key.status !== 'configured'}
                onClick={() => void key.clear()}
              >
                {t('settings.speech.clear')}
              </button>
            </div>
          </form>
          {key.detail ? (
            <ErrorBanner message={key.message} detail={key.detail} />
          ) : (
            <p className="settings-hint settings-message" role="status">
              {key.message || t('settings.speech.keyHint')}
            </p>
          )}
        </div>
      ) : null}
    </>
  );
}
