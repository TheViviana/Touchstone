import type { MessageKey } from '@kernel';
import type { AppConfigValues, SettingsService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { useServices } from '../shell/services-context';
import type { ConfigFormState } from './useConfigForm';

export interface RoutingPanelProps {
  settings?: SettingsService;
  config: ConfigFormState;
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

/** 模型路由：对话 / 写作 / 翻译分别选模型，留空跟随默认模型；并显示当前生效模型。 */
export function RoutingPanel({ settings, config }: RoutingPanelProps) {
  const t = useT();
  const locale = useLocale();
  const { modelRouting } = useServices();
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
  const effective = (route: string): string => route.trim() || fallbackLabel;

  async function saveRoutes(): Promise<void> {
    const saved: AppConfigValues | null = await config.save();
    if (saved) {
      modelRouting.save({
        chat: saved.routeChatModel,
        writing: saved.routeWritingModel,
        translate: saved.routeTranslateModel,
      });
    }
  }

  return (
    <div className="settings-panel" data-testid="settings-panel-routing">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.routing.title')}</h3>
          <p className="settings-card__desc">
            {t('settings.routing.desc', { fallback: fallbackLabel })}
          </p>
        </div>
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
                <span className="settings-hint" data-testid={`routing-effective-${route.task}`}>
                  {t('settings.routing.effective', { model: effective(current) })}
                </span>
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
          <button
            type="button"
            className="button button--accent"
            data-testid="routing-save"
            disabled={config.saving}
            onClick={() => void saveRoutes()}
          >
            {config.saving ? t('settings.routing.saving') : t('settings.routing.save')}
          </button>
        </div>
        {config.message ? <p className="settings-hint settings-message">{config.message}</p> : null}
        {error || config.error ? (
          error ? (
            <ErrorBanner message={error.message} code={error.code} detail={error.detail} />
          ) : (
            <ErrorBanner
              message={config.error}
              code={config.errorCode}
              detail={config.errorDetail}
            />
          )
        ) : null}
        {!loading && models.length === 0 && !error ? (
          <p className="settings-hint">{t('settings.routing.noModels')}</p>
        ) : null}
      </section>
    </div>
  );
}
