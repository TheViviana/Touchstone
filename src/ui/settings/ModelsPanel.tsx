import type { MessageKey } from '@kernel';
import type { DiagnosticsService, SettingsService } from '@services';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import {
  MODEL_PROVIDERS,
  detectModelProvider,
  normalizeBaseUrl,
  pickDefaultModel,
  type ProviderKind,
} from './model-providers';
import { SettingsCard } from './SettingsCard';
import { SettingsEffectBadge } from './SettingsEffectBadge';
import { keyStatusLabel, useSecretKey } from './useSecretKey';
import type { ConfigFormState } from './useConfigForm';

const PROVIDER_GROUPS: readonly { kind: ProviderKind; labelKey: MessageKey }[] = [
  { kind: 'local', labelKey: 'settings.models.providerGroup.local' },
  { kind: 'api', labelKey: 'settings.models.providerGroup.api' },
  { kind: 'custom', labelKey: 'settings.models.providerGroup.custom' },
];

export interface ModelsPanelProps {
  settings?: SettingsService;
  diagnostics?: DiagnosticsService;
  config: ConfigFormState;
}

/** 模型服务：提供商与模型配置直接展示，Key 与保存栏常驻下方。 */
export function ModelsPanel({ settings, diagnostics, config }: ModelsPanelProps) {
  const t = useT();
  const locale = useLocale();
  const key = useSecretKey(settings, 'llm');
  const [probeBusy, setProbeBusy] = useState(false);
  const [probeMessage, setProbeMessage] = useState('');
  const [probeError, setProbeError] = useState<ErrorDisplay | null>(null);
  const [modelsBusy, setModelsBusy] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [modelsMessage, setModelsMessage] = useState('');
  const [modelsError, setModelsError] = useState<ErrorDisplay | null>(null);
  const fetchedForRef = useRef('');
  const values = config.values;
  const provider = values ? detectModelProvider(values.llmUrl) : MODEL_PROVIDERS[0]!;
  const providerLabel = t(provider.apiKeyKey);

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
      setModelsMessage(list.length > 0 ? '' : t('settings.models.noModelsReturned'));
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
      <section className="settings-card" data-search-anchor="card-models-provider">
        <div className="settings-card__head">
          <div className="settings-card__title-row">
            <h3 className="settings-card__title">{t('settings.models.providerCardTitle')}</h3>
            <SettingsEffectBadge effect="save" />
          </div>
          <p className="settings-card__desc">{t('settings.models.providerCardDesc')}</p>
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
                {PROVIDER_GROUPS.map((group) => (
                  <optgroup key={group.kind} label={t(group.labelKey)}>
                    {MODEL_PROVIDERS.filter((item) => item.kind === group.kind).map((item) => (
                      <option key={item.id} value={item.id}>
                        {t(item.labelKey)}
                      </option>
                    ))}
                  </optgroup>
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
                {modelsBusy ? (
                  t('settings.models.modelOption.loading')
                ) : (
                  <span {...(modelsMessage ? { 'data-testid': 'omlx-models-message' } : {})}>
                    {modelsMessage ||
                      (models.length > 0
                        ? t('settings.models.discovered', { count: models.length })
                        : t('settings.models.optionsHint'))}
                  </span>
                )}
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
        {settings || diagnostics ? (
          <>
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
            </div>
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
          </>
        ) : null}
      </section>
      {settings ? (
        <SettingsCard
          anchor="card-models-key"
          testId="settings-card-models-key"
          title={t('settings.models.keyCardTitle')}
          desc={t('settings.models.keyCardDesc')}
          effect="save"
        >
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
                  {t('settings.key.save')}
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  disabled={key.busy || key.status !== 'configured'}
                  onClick={() => void key.clear()}
                >
                  {t('settings.key.clear')}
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
        </SettingsCard>
      ) : null}
    </div>
  );
}
