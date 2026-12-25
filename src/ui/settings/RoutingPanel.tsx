import type { AppConfigValues, SettingsService } from '@services';
import { useCallback, useEffect, useState } from 'react';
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
  label: string;
}> = [
  { field: 'routeChatModel', task: 'chat', label: '对话模型' },
  { field: 'routeWritingModel', task: 'writing', label: '写作模型' },
  { field: 'routeTranslateModel', task: 'translate', label: '翻译模型' },
];

/** 模型路由：对话 / 写作 / 翻译分别选模型，留空跟随默认模型；并显示当前生效模型。 */
export function RoutingPanel({ settings, config }: RoutingPanelProps) {
  const { modelRouting } = useServices();
  const values = config.values;
  const [models, setModels] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadModels = useCallback(async () => {
    if (!settings?.listLlmModels) return;
    setLoading(true);
    setError('');
    try {
      setModels(await settings.listLlmModels());
    } catch (cause) {
      setModels([]);
      setError(cause instanceof Error ? cause.message : '模型发现失败');
    } finally {
      setLoading(false);
    }
  }, [settings]);

  useEffect(() => {
    void loadModels();
  }, [loadModels]);

  if (!values) {
    return (
      <div className="settings-panel" data-testid="settings-panel-routing">
        <p className="settings-hint">
          {config.loading ? '正在读取配置…' : config.error || '当前环境不支持读写 config.toml'}
        </p>
      </div>
    );
  }

  const fallbackLabel = values.llmModel.trim() || '自动选择';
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
          <h3 className="settings-card__title">模型路由</h3>
          <p className="settings-card__desc">
            为对话、写作、翻译分别指定模型；对话路由优先于对话页的临时选择，其余任务未配置时回退默认模型（当前默认：
            {fallbackLabel}）。保存后立即进入对应服务调用，无需重启。
          </p>
        </div>
        <div className="settings-form-grid">
          {ROUTES.map((route) => {
            const current = values[route.field];
            const options = current && !models.includes(current) ? [current, ...models] : models;
            return (
              <label key={route.field} className="settings-field">
                <span>{route.label}</span>
                <select
                  className="input input--select"
                  aria-label={route.label}
                  data-testid={`routing-${route.task}`}
                  value={current}
                  onChange={(event) => config.update({ [route.field]: event.target.value })}
                >
                  <option value="">跟随默认（{fallbackLabel}）</option>
                  {options.map((model) => (
                    <option key={model} value={model}>
                      {model}
                    </option>
                  ))}
                </select>
                <span className="settings-hint" data-testid={`routing-effective-${route.task}`}>
                  当前生效：{effective(current)}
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
            {loading ? '正在检测…' : '重新检测模型'}
          </button>
          <button
            type="button"
            className="button button--accent"
            data-testid="routing-save"
            disabled={config.saving}
            onClick={() => void saveRoutes()}
          >
            {config.saving ? '保存中…' : '保存路由'}
          </button>
        </div>
        {config.message ? <p className="settings-hint settings-message">{config.message}</p> : null}
        {error || config.error ? (
          <p className="error-banner" role="alert">
            {error || config.error}
          </p>
        ) : null}
        {!loading && models.length === 0 && !error ? (
          <p className="settings-hint">
            未发现可选模型；仍可「跟随默认」，或先到「模型与翻译」检查服务地址与 API Key。
          </p>
        ) : null}
      </section>
    </div>
  );
}
