import type { MessageKey } from '@kernel';
import type { SettingsService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { SettingsCard } from './SettingsCard';
import type { ConfigFormState } from './useConfigForm';

export interface RoutingPanelProps {
  settings?: SettingsService;
  config: ConfigFormState;
  /** 同一分区已有配置小节展示不可用提示时隐藏重复提示。 */
  hideUnavailable?: boolean;
}

type RouteField = 'routeChatModel' | 'routeWritingModel' | 'routeTranslateModel';

const ROUTES: ReadonlyArray<{
  field: RouteField;
  task: 'chat' | 'writing' | 'translate';
  labelKey: MessageKey;
}> = [
  { field: 'routeChatModel', task: 'chat', labelKey: 'settings.routing.route.chat' },
  { field: 'routeWritingModel', task: 'writing', labelKey: 'settings.routing.route.writing' },
  { field: 'routeTranslateModel', task: 'translate', labelKey: 'settings.routing.route.translate' },
];

/** 模型路由：对话 / 写作 / 翻译分别选模型，留空跟随默认模型；仅显式覆盖时补充生效模型。 */
export function RoutingPanel({ settings, config, hideUnavailable = false }: RoutingPanelProps) {
  const t = useT();
  const locale = useLocale();
  const values = config.values;
  const [models, setModels] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ErrorDisplay | null>(null);

  const loadModels = useCallback(async () => {
    if (!settings?.listLlmModels) return;
    setLoading(true);
    setError(null);
    try {
      setModels(await settings.listLlmModels());
    } catch (cause) {
      setModels([]);
      setError(errorDisplay(cause, t, 'settings.routing.discoverFailed', locale));
    } finally {
      setLoading(false);
    }
  }, [settings, t, locale]);

  useEffect(() => {
    void loadModels();
  }, [loadModels]);

  if (!values) {
    if (hideUnavailable) return null;
    return (
      <div className="settings-panel" data-testid="settings-panel-routing">
        {config.loading ? (
          <p className="settings-hint">{t('settings.routing.loadingConfig')}</p>
        ) : config.error ? (
          <ErrorBanner message={config.error} code={config.errorCode} detail={config.errorDetail} />
        ) : (
          <p className="settings-hint">{t('settings.routing.configUnsupported')}</p>
        )}
      </div>
    );
  }

  const fallbackLabel = values.llmModel.trim() || t('settings.routing.autoSelect');

  return (
    <div className="settings-panel" data-testid="settings-panel-routing">
      <SettingsCard
        anchor="card-tasks-routing"
        testId="settings-card-routing"
        title={t('settings.routing.title')}
        desc={t('settings.routing.desc', { fallback: fallbackLabel })}
        effect="save"
      >
        <div className="settings-form-grid">
          {ROUTES.map((route) => {
            const current = values[route.field];
            const options = current && !models.includes(current) ? [current, ...models] : models;
            const label = t(route.labelKey);
            return (
              <label key={route.field} className="settings-field">
                <span>{label}</span>
                <select
                  className="input input--select"
                  aria-label={label}
                  data-testid={`routing-${route.task}`}
                  value={current}
                  onChange={(event) => config.update({ [route.field]: event.target.value })}
                >
                  <option value="">
                    {t('settings.routing.followDefault', { fallback: fallbackLabel })}
                  </option>
                  {options.map((model) => (
                    <option key={model} value={model}>
                      {model}
                    </option>
                  ))}
                </select>
                {current.trim() !== '' ? (
                  <span className="settings-hint" data-testid={`routing-effective-${route.task}`}>
                    {t('settings.routing.effective', { model: current.trim() })}
                  </span>
                ) : null}
              </label>
            );
          })}
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="routing-redetect"
            disabled={!settings?.listLlmModels || loading}
            onClick={() => void loadModels()}
          >
            {loading ? t('settings.routing.redetecting') : t('settings.routing.redetect')}
          </button>
        </div>
        {error ? (
          <ErrorBanner message={error.message} code={error.code} detail={error.detail} />
        ) : null}
        {!loading && models.length === 0 && !error ? (
          <p className="settings-hint">{t('settings.routing.noModels')}</p>
        ) : null}
      </SettingsCard>
    </div>
  );
}
