import { filterSpeechModels } from '@kernel';
import { TTS_FORMAT_OPTIONS, TTS_SPEED_MAX, TTS_SPEED_MIN, TTS_VOICE_OPTIONS } from '@services';
import type { SettingsService, SpeechService, SttService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { playAudioPreview } from '../speech/speech-runtime';
import { SttSection } from './SttSection';
import { keyStatusLabel, useSecretKey } from './useSecretKey';
import type { ConfigFormState } from './useConfigForm';

export interface SpeechPanelProps {
  settings?: SettingsService;
  speech?: SpeechService;
  stt?: SttService;
  config: ConfigFormState;
}

/** 语音设置：OpenAI 兼容 /v1/audio/speech 服务、自动发现的语音模型、音色与试听。 */
export function SpeechPanel({ settings, speech, stt, config }: SpeechPanelProps) {
  const t = useT();
  const locale = useLocale();
  const key = useSecretKey(settings, 'tts');
  const values = config.values;
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<ErrorDisplay | null>(null);
  const [notice, setNotice] = useState('');

  const discover = useCallback(async () => {
    if (!speech) return;
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      const list = await speech.listModels();
      setModels(list);
      const filtered = filterSpeechModels(list);
      setMessage(
        filtered.length > 0
          ? t('settings.speech.discoverFound', { count: filtered.length, total: list.length })
          : t('settings.speech.discoverNone', { count: list.length }),
      );
    } catch (cause) {
      setModels([]);
      setError(errorDisplay(cause, t, 'settings.speech.discoverFailed', locale));
    } finally {
      setBusy(false);
    }
  }, [speech, t, locale]);

  useEffect(() => {
    void discover();
  }, [discover]);

  async function probeConnection(): Promise<void> {
    if (!speech || busy) return;
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const result = await speech.probe();
      setNotice(t('settings.speech.probeOk', { model: result.model }));
    } catch (cause) {
      setError(errorDisplay(cause, t, 'settings.speech.probeFailed', locale));
    } finally {
      setBusy(false);
    }
  }

  async function preview(): Promise<void> {
    if (!speech || busy || !values) return;
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const audio = await speech.synthesize(
        {
          text: t('settings.speech.previewText'),
          voice: values.ttsVoice,
          speed: values.ttsSpeed,
          format: values.ttsFormat,
        },
        locale,
      );
      await playAudioPreview(audio.bytes, audio.mediaType);
      setNotice(
        t('settings.speech.previewOk', { format: audio.format, mediaType: audio.mediaType }),
      );
    } catch (cause) {
      setError(errorDisplay(cause, t, 'settings.speech.previewFailed', locale));
    } finally {
      setBusy(false);
    }
  }

  if (!values) {
    return (
      <div className="settings-panel" data-testid="settings-panel-speech">
        <p className="settings-hint">
          {config.loading
            ? t('settings.speech.loadingConfig')
            : config.error || t('settings.speech.noConfig')}
        </p>
      </div>
    );
  }

  const speechModels = filterSpeechModels(models);
  const selectable =
    values.ttsModel && !speechModels.includes(values.ttsModel)
      ? [values.ttsModel, ...speechModels]
      : speechModels;

  return (
    <div className="settings-panel" data-testid="settings-panel-speech">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.speech.ttsTitle')}</h3>
          <p className="settings-card__desc">{t('settings.speech.ttsDesc')}</p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field settings-field--wide">
            <span>{t('settings.speech.urlLabel')}</span>
            <input
              className="input"
              aria-label={t('settings.speech.urlAria')}
              data-testid="tts-url"
              placeholder={values.llmUrl || t('settings.speech.urlPlaceholder')}
              value={values.ttsUrl}
              onChange={(event) => config.update({ ttsUrl: event.target.value })}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.speech.modelLabel')}</span>
            <select
              className="input input--select"
              aria-label={t('settings.speech.modelAria')}
              data-testid="tts-model"
              value={values.ttsModel}
              onChange={(event) => config.update({ ttsModel: event.target.value })}
            >
              <option value="">{t('settings.speech.modelAuto')}</option>
              {selectable.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>{t('settings.speech.voiceLabel')}</span>
            <input
              className="input"
              list="tts-voice-options"
              aria-label={t('settings.speech.voiceAria')}
              data-testid="tts-voice"
              value={values.ttsVoice}
              onChange={(event) => config.update({ ttsVoice: event.target.value })}
            />
            <datalist id="tts-voice-options">
              {TTS_VOICE_OPTIONS.map((voice) => (
                <option key={voice} value={voice} />
              ))}
            </datalist>
          </label>
          <label className="settings-field">
            <span>
              {t('settings.speech.speedLabel', { min: TTS_SPEED_MIN, max: TTS_SPEED_MAX })}
            </span>
            <input
              className="input"
              type="number"
              step={0.05}
              min={TTS_SPEED_MIN}
              max={TTS_SPEED_MAX}
              aria-label={t('settings.speech.speedAria')}
              data-testid="tts-speed"
              value={values.ttsSpeed}
              onChange={(event) => config.update({ ttsSpeed: Number(event.target.value) || 1 })}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.speech.formatLabel')}</span>
            <select
              className="input input--select"
              aria-label={t('settings.speech.formatAria')}
              data-testid="tts-format"
              value={values.ttsFormat}
              onChange={(event) => config.update({ ttsFormat: event.target.value })}
            >
              {TTS_FORMAT_OPTIONS.map((format) => (
                <option key={format} value={format}>
                  {format}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="tts-redetect"
            disabled={!speech || busy}
            onClick={() => void discover()}
          >
            {t('settings.speech.redetect')}
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="tts-probe"
            disabled={!speech || busy}
            onClick={() => void probeConnection()}
          >
            {t('settings.speech.probe')}
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="tts-preview"
            disabled={!speech || busy}
            onClick={() => void preview()}
          >
            {t('settings.speech.preview')}
          </button>
          <button
            type="button"
            className="button button--accent"
            data-testid="tts-save"
            disabled={config.saving}
            onClick={() => {
              setError(null);
              void config.save();
            }}
          >
            {config.saving ? t('settings.speech.saving') : t('settings.speech.saveConfig')}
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
            data-testid="tts-probe-result"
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
        <p className="settings-hint">{t('settings.speech.hint')}</p>
      </section>
      {settings ? (
        <div className="settings-key-block">
          <p className="settings-key-status" data-testid="tts-key-status">
            {t('settings.speech.keyStatus', { status: keyStatusLabel(key.status, t) })}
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
              aria-label={t('settings.speech.keyAria')}
              autoComplete="off"
              spellCheck={false}
              placeholder={t('settings.speech.keyPlaceholder')}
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
      <SttSection settings={settings} stt={stt} config={config} />
    </div>
  );
}
