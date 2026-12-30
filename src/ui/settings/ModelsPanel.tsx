import type { DiagnosticsService, SettingsService } from '@services';
import { TRANSLATE_LANGUAGES, type TranslateLanguage } from '@kernel';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { useTranslateSettings } from '../reading/translate-settings';
import { ErrorBanner } from '../shell/ErrorBanner';
import { useChatPrefsForm } from './chat-prefs-form';
import {
  MODEL_PROVIDERS,
  detectModelProvider,
  normalizeBaseUrl,
  pickDefaultModel,
} from './model-providers';
import { aiHint } from './models-helpers';
import { keyStatusLabel, useSecretKey } from './useSecretKey';
import type { ConfigFormState } from './useConfigForm';

export interface ModelsPanelProps {
  settings?: SettingsService;
  diagnostics?: DiagnosticsService;
  config: ConfigFormState;
}

/** 模型与翻译：提供商/模型自动发现（对齐 AnythingLLM）、本地 Key、生成参数、翻译与连通性检测。 */
export function ModelsPanel({ settings, diagnostics, config }: ModelsPanelProps) {
  const t = useT();
  const locale = useLocale();
  const [translateState, updateTranslate] = useTranslateSettings();
  const key = useSecretKey(settings, 'llm');
  const [probeBusy, setProbeBusy] = useState(false);
  const [probeMessage, setProbeMessage] = useState('');
  const [probeError, setProbeError] = useState<ErrorDisplay | null>(null);
  const [modelsBusy, setModelsBusy] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [modelsMessage, setModelsMessage] = useState('');
  const [modelsError, setModelsError] = useState<ErrorDisplay | null>(null);
  const fetchedForRef = useRef('');
  const chatPrefs = useChatPrefsForm(locale);
  const values = config.values;
  const provider = values ? detectModelProvider(values.llmUrl) : MODEL_PROVIDERS[0]!;
  const providerLabel = t(provider.apiKeyKey);
  const aiDisabled = settings !== undefined && key.status !== 'configured';

  const fetchModels = useCallback(async (): Promise<void> => {
    if (modelsBusy) return;
    if (!settings?.listLlmModels) {
      setModelsMessage(t('settings.models.discoveryUnavailable'));
      return;
    }
    setModelsBusy(true);
    setModelsMessage('');
    setModelsError(null);
    try {
      const list = await settings.listLlmModels();
      setModels(list);
      const current = values?.llmModel.trim() ?? '';
      const preferred = current !== '' && list.includes(current) ? current : pickDefaultModel(list);
      if (preferred && preferred !== current) config.update({ llmModel: preferred });
      const chatModels = list.filter(
        (model) => !/(embed|rerank|whisper|tts|speech|audio|image)/i.test(model),
      );
      const shown = (chatModels.length > 0 ? chatModels : list).join(
        t('settings.models.listSeparator'),
      );
      setModelsMessage(
        list.length > 0
          ? preferred
            ? t('settings.models.availableModelsWithDefault', {
                models: shown,
                default: preferred,
              })
            : t('settings.models.availableModels', { models: shown })
          : t('settings.models.noModelsReturned'),
      );
    } catch (error) {
      setModelsError(errorDisplay(error, t, 'settings.models.fetchFailed', locale));
    } finally {
      setModelsBusy(false);
    }
  }, [modelsBusy, settings, values, config, t, locale]);

  const llmUrl = values?.llmUrl?.trim() ?? '';
  useEffect(() => {
    if (llmUrl === '' || key.status === 'checking') return;
    if (fetchedForRef.current === `${llmUrl}|${key.status}`) return;
    fetchedForRef.current = `${llmUrl}|${key.status}`;
    void fetchModels();
  }, [fetchModels, llmUrl, key.status]);

  async function probe(): Promise<void> {
    if (!diagnostics || probeBusy) return;
    setProbeBusy(true);
    setProbeMessage('');
    setProbeError(null);
    try {
      const snapshot = await diagnostics.snapshot();
      const llm = snapshot.services.find((service) => service.id === 'llm');
      setProbeMessage(
        llm
          ? t('settings.models.probe.result', {
              name: llm.name,
              status:
                llm.status === 'ok'
                  ? t('settings.models.probe.available')
                  : t('settings.models.probe.unavailable'),
              detail: llm.detail,
            })
          : t('settings.models.probe.notFound'),
      );
    } catch (error) {
      setProbeError(errorDisplay(error, t, 'settings.models.probeFailed', locale));
    } finally {
      setProbeBusy(false);
    }
  }

  return (
    <div className="settings-panel" data-testid="settings-panel-models">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.models.title')}</h3>
          <p className="settings-card__desc">{t('settings.models.desc')}</p>
        </div>
        {settings && values ? (
          <div className="settings-form-grid">
            <label className="settings-field settings-field--wide">
              <span>{t('settings.models.providerLabel')}</span>
              <select
                className="input input--select"
                aria-label={t('settings.models.providerAria')}
                value={provider.id}
                disabled={config.saving}
                onChange={(event) => {
                  const next = MODEL_PROVIDERS.find((item) => item.id === event.target.value);
                  if (next && next.baseUrl !== '') {
                    config.update({ llmUrl: next.baseUrl, llmModel: '' });
                    setModels([]);
                  }
                }}
              >
                {MODEL_PROVIDERS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {t(item.labelKey)}
                  </option>
                ))}
              </select>
              <small className="settings-hint">{t(provider.hintKey)}</small>
            </label>
            <label className="settings-field settings-field--wide">
              <span>{t('settings.models.baseUrlLabel')}</span>
              <input
                className="input"
                aria-label={
                  provider.id === 'omlx'
                    ? t('settings.models.baseUrlAriaOmlx')
                    : t('settings.models.baseUrlAria')
                }
                placeholder={t('settings.models.baseUrlPlaceholder')}
                value={values.llmUrl}
                disabled={config.saving}
                onChange={(event) => {
                  config.update({ llmUrl: event.target.value });
                  setModels([]);
                }}
                onBlur={(event) => {
                  const normalized = normalizeBaseUrl(event.target.value);
                  if (normalized !== event.target.value) config.update({ llmUrl: normalized });
                }}
              />
            </label>
            <label className="settings-field settings-field--wide">
              <span>{t('settings.models.chatModelLabel')}</span>
              <select
                className="input input--select"
                aria-label={t('settings.models.modelAria')}
                data-testid="model-select"
                value={values.llmModel}
                disabled={config.saving}
                onChange={(event) => config.update({ llmModel: event.target.value })}
              >
                <option value="">
                  {modelsBusy && models.length === 0
                    ? t('settings.models.modelOption.loading')
                    : models.length === 0
                      ? t('settings.models.modelOption.empty')
                      : t('settings.models.modelOption.auto')}
                </option>
                {values.llmModel && !models.includes(values.llmModel) ? (
                  <option value={values.llmModel}>
                    {t('settings.models.modelOption.currentMissing', { model: values.llmModel })}
                  </option>
                ) : null}
                {models.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
              <small className="settings-hint" data-testid="model-options-status">
                {modelsBusy
                  ? t('settings.models.modelOption.loading')
                  : modelsMessage ||
                    (models.length > 0
                      ? t('settings.models.discovered', { count: models.length })
                      : t('settings.models.optionsHint'))}
              </small>
            </label>
          </div>
        ) : settings ? (
          config.loading ? (
            <p className="settings-hint">{t('settings.models.loadingConfig')}</p>
          ) : config.error ? (
            <ErrorBanner
              message={config.error}
              code={config.errorCode}
              detail={config.errorDetail}
            />
          ) : (
            <p className="settings-hint">{t('settings.models.noConfig')}</p>
          )
        ) : (
          <p className="settings-hint">{t('settings.models.configUnsupported')}</p>
        )}
        {settings ? (
          <div className="settings-key-block">
            <p className="settings-key-status" data-testid="llm-key-status">
              {t('settings.models.keyStatus', {
                label: providerLabel,
                status: keyStatusLabel(key.status, t),
              })}
            </p>
            <form
              className="settings-key-form"
              onSubmit={(event) => {
                event.preventDefault();
                void key.save();
              }}
            >
              <input
                id="omlx-api-key"
                className="input"
                type="password"
                aria-label={
                  provider.id === 'omlx' ? t(provider.apiKeyKey) : t('settings.models.apiKeyAria')
                }
                autoComplete="off"
                spellCheck={false}
                placeholder={t('settings.models.apiKeyPlaceholder')}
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
                  {t('settings.models.clearKey')}
                </button>
              </div>
            </form>
            {key.detail ? (
              <ErrorBanner message={key.message} detail={key.detail} />
            ) : (
              <p className="settings-hint settings-message" role="status">
                {key.message || t('settings.models.keyHint')}
              </p>
            )}
          </div>
        ) : null}
        {settings || diagnostics ? (
          <div className="settings-inline-actions">
            {settings?.listLlmModels ? (
              <button
                type="button"
                className="button button--ghost"
                data-testid="omlx-fetch-models"
                disabled={modelsBusy}
                onClick={() => void fetchModels()}
              >
                {modelsBusy ? t('settings.models.fetching') : t('settings.models.fetchModels')}
              </button>
            ) : null}
            {diagnostics ? (
              <button
                type="button"
                className="button button--ghost"
                disabled={probeBusy}
                onClick={() => void probe()}
              >
                {probeBusy
                  ? t('settings.models.probing')
                  : provider.id === 'omlx'
                    ? t('settings.models.probeOmlx')
                    : t('settings.models.probeModel')}
              </button>
            ) : null}
            {probeError ? (
              <ErrorBanner
                message={probeError.message}
                code={probeError.code}
                detail={probeError.detail}
              />
            ) : null}
            {probeMessage ? (
              <span className="settings-hint" role="status">
                {probeMessage}
              </span>
            ) : null}
            {modelsError ? (
              <ErrorBanner
                message={modelsError.message}
                code={modelsError.code}
                detail={modelsError.detail}
                testId="omlx-models-message"
              />
            ) : null}
            {modelsMessage ? (
              <span className="settings-hint" role="status" data-testid="omlx-models-message">
                {modelsMessage}
              </span>
            ) : null}
          </div>
        ) : null}
        {values ? (
          <div className="settings-inline-actions">
            <button
              type="button"
              className="button button--accent"
              disabled={config.saving}
              onClick={() => void config.save()}
            >
              {config.saving ? t('settings.models.saving') : t('settings.models.saveConfig')}
            </button>
            {config.error ? (
              <ErrorBanner
                message={config.error}
                code={config.errorCode}
                detail={config.errorDetail}
              />
            ) : null}
            {config.message ? (
              <span className="settings-hint" role="status">
                {config.message}
              </span>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="settings-card" data-testid="chat-prefs-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.models.chatPrefs.title')}</h3>
          <p className="settings-card__desc">{t('settings.models.chatPrefs.desc')}</p>
        </div>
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
          </label>
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.historyCharLimitLabel')}</span>
            <input
              className="input"
              type="number"
              min={100}
              max={2000}
              step={50}
              aria-label={t('settings.models.chatPrefs.historyCharLimitAria')}
              value={chatPrefs.draft.historyCharLimit}
              onChange={(event) => chatPrefs.setHistoryCharLimit(Number(event.target.value))}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.maxContextCharsLabel')}</span>
            <input
              className="input"
              type="number"
              min={500}
              max={16000}
              step={500}
              aria-label={t('settings.models.chatPrefs.maxContextCharsAria')}
              value={chatPrefs.draft.maxContextChars}
              onChange={(event) => chatPrefs.setMaxContextChars(Number(event.target.value))}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.temperatureLabel')}</span>
            <input
              className="input"
              type="number"
              min={0}
              max={2}
              step={0.1}
              aria-label={t('settings.models.chatPrefs.temperatureAria')}
              value={chatPrefs.draft.temperature}
              onChange={(event) => chatPrefs.setTemperature(Number(event.target.value))}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.maxTokensLabel')}</span>
            <input
              className="input"
              type="number"
              min={64}
              max={8192}
              step={64}
              aria-label={t('settings.models.chatPrefs.maxTokensAria')}
              value={chatPrefs.draft.maxTokens}
              onChange={(event) => chatPrefs.setMaxTokens(Number(event.target.value))}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.topKLabel')}</span>
            <input
              className="input"
              type="number"
              min={1}
              max={20}
              aria-label={t('settings.models.chatPrefs.topKAria')}
              value={chatPrefs.draft.topK}
              onChange={(event) => chatPrefs.setTopK(Number(event.target.value))}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.similarityLabel')}</span>
            <input
              className="input"
              type="number"
              min={0}
              max={1}
              step={0.05}
              aria-label={t('settings.models.chatPrefs.similarityAria')}
              value={chatPrefs.draft.similarityThreshold}
              onChange={(event) => chatPrefs.setSimilarityThreshold(Number(event.target.value))}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.models.chatPrefs.historyTurnsLabel')}</span>
            <input
              className="input"
              type="number"
              min={2}
              max={20}
              step={1}
              aria-label={t('settings.models.chatPrefs.historyTurnsAria')}
              value={chatPrefs.draft.historyTurns}
              onChange={(event) => chatPrefs.setHistoryTurns(Number(event.target.value))}
            />
          </label>
          <label className="settings-field settings-field--wide">
            <span>{t('settings.models.chatPrefs.systemPromptLabel')}</span>
            <textarea
              className="input"
              rows={3}
              aria-label={t('settings.models.chatPrefs.systemPromptAria')}
              placeholder={t('settings.models.chatPrefs.systemPromptPlaceholder')}
              value={chatPrefs.draft.systemPrompt}
              onChange={(event) => chatPrefs.setSystemPrompt(event.target.value)}
            />
          </label>
          <label className="settings-field settings-field--wide">
            <span>{t('settings.models.chatPrefs.queryPromptLabel')}</span>
            <textarea
              className="input"
              rows={3}
              aria-label={t('settings.models.chatPrefs.queryPromptAria')}
              placeholder={t('settings.models.chatPrefs.queryPromptPlaceholder')}
              value={chatPrefs.draft.queryModePrompt}
              onChange={(event) => chatPrefs.setQueryModePrompt(event.target.value)}
            />
          </label>
          <label className="settings-field settings-field--wide">
            <span>{t('settings.models.chatPrefs.refusalLabel')}</span>
            <input
              className="input"
              aria-label={t('settings.models.chatPrefs.refusalAria')}
              placeholder={t('settings.models.chatPrefs.refusalPlaceholder')}
              value={chatPrefs.draft.refusalResponse}
              onChange={(event) => chatPrefs.setRefusalResponse(event.target.value)}
            />
          </label>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--accent"
            data-testid="chat-prefs-save"
            disabled={!chatPrefs.dirty}
            onClick={chatPrefs.save}
          >
            {t('settings.models.chatPrefs.save')}
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="chat-prefs-reset"
            onClick={chatPrefs.reset}
          >
            {t('settings.models.chatPrefs.reset')}
          </button>
          {chatPrefs.savedAt ? (
            <span className="settings-hint" role="status">
              {t('settings.models.chatPrefs.savedAt', { time: chatPrefs.savedAt })}
            </span>
          ) : null}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.models.translate.title')}</h3>
          <p className="settings-card__desc">{t('settings.models.translate.desc')}</p>
        </div>
        <fieldset className="settings-fieldset">
          <legend className="settings-fieldset__legend">
            {t('settings.models.translate.modeLegend')}
          </legend>
          <label className="settings-radio">
            <input
              type="radio"
              name="translate-mode"
              checked={translateState.mode === 'ai'}
              disabled={aiDisabled}
              onChange={() => updateTranslate({ mode: 'ai' })}
            />
            <span>
              <span className="settings-radio__title">
                {t('settings.models.translate.aiTitle')}
              </span>
              <span className="settings-radio__desc">{aiHint(settings, key.status, t)}</span>
            </span>
          </label>
          <label className="settings-radio">
            <input
              type="radio"
              name="translate-mode"
              checked={translateState.mode === 'online'}
              onChange={() => updateTranslate({ mode: 'online' })}
            />
            <span>
              <span className="settings-radio__title">
                {t('settings.models.translate.onlineTitle')}
              </span>
              <span className="settings-radio__desc">
                {t('settings.models.translate.onlineDesc')}
              </span>
            </span>
          </label>
        </fieldset>
        <label className="settings-field">
          <span>{t('settings.models.translate.targetLabel')}</span>
          <select
            aria-label={t('settings.models.translate.targetAria')}
            className="input input--select"
            value={translateState.targetLang}
            onChange={(event) =>
              updateTranslate({ targetLang: event.target.value as TranslateLanguage })
            }
          >
            {TRANSLATE_LANGUAGES.map((language) => (
              <option key={language} value={language}>
                {language}
              </option>
            ))}
          </select>
        </label>
      </section>
    </div>
  );
}
