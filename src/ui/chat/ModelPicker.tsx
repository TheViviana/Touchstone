import type { AppConfigValues, SettingsService } from '@services';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { detectModelProvider } from '../settings/model-providers';
import { requestOpenSettings } from '../settings/settings-events';
import { ErrorBanner } from '../shell/ErrorBanner';
import { Icon } from '../shell/Icon';

export interface ModelPickerProps {
  settings?: SettingsService;
  /** 空串表示使用 RAG2 桥自动选择的默认模型。 */
  value: string;
  onChange(model: string): void;
  /** 模型路由里为对话指定的模型；仅用于显示当前生效模型。 */
  routedModel?: string;
  disabled?: boolean;
}

/**
 * 对话页模型切换器（AnythingLLM 形制）：按钮弹出当前提供商的可用模型列表，
 * 选项只来自 `/v1/models` 自动发现；每次打开菜单或点「重新检测」都会重新探测，不再提供手动输入兜底。
 */
export function ModelPicker({
  settings,
  value,
  onChange,
  routedModel = '',
  disabled,
}: ModelPickerProps) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [providerLabel, setProviderLabel] = useState<string | null>(null);
  const [config, setConfig] = useState<AppConfigValues | null>(null);
  const [message, setMessage] = useState<ErrorDisplay | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  // 路由优先（与写作一致）：配置了对话路由时真正生效的是路由模型，触发器要如实显示。
  const shown = routedModel || value;

  useEffect(() => {
    const onPointerDown = (event: MouseEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const requestRef = useRef(0);
  const loadModels = useCallback(async (): Promise<void> => {
    if (!settings) return;
    const request = ++requestRef.current;
    setLoading(true);
    setMessage(null);
    try {
      const loaded = await settings.loadConfig();
      if (request !== requestRef.current) return;
      setConfig(loaded);
      setProviderLabel(detectModelProvider(loaded.llmUrl).label);
      if (settings.listLlmModels) {
        const list = await settings.listLlmModels();
        if (request !== requestRef.current) return;
        setModels(list);
      }
    } catch (error) {
      if (request === requestRef.current) {
        setMessage(errorDisplay(error, t, 'chat.modelPicker.listFailed', locale));
      }
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [locale, settings, t]);

  useEffect(() => {
    void loadModels();
    return () => {
      requestRef.current += 1;
    };
  }, [loadModels]);

  async function choose(rawModel: string): Promise<void> {
    const model = rawModel.trim();
    onChange(model);
    setOpen(false);
    setMessage(null);
    if (!settings) return;
    try {
      const base = config ?? (await settings.loadConfig());
      const saved = await settings.saveConfig({ ...base, llmModel: model });
      setConfig(saved);
    } catch (error) {
      setMessage(errorDisplay(error, t, 'chat.modelPicker.saveFailed', locale));
    }
  }

  return (
    <div className="model-picker" ref={rootRef}>
      <button
        type="button"
        className="model-picker__trigger"
        data-testid="chat-model-picker"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('chat.modelPicker.triggerAria', {
          model: shown || t('chat.modelPicker.autoAria'),
        })}
        disabled={disabled || !settings}
        title={
          settings ? t('chat.modelPicker.triggerTitle') : t('chat.modelPicker.noSettingsTitle')
        }
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadModels();
        }}
      >
        <span className="model-picker__dot" aria-hidden="true" />
        <span className="model-picker__name">
          {shown
            ? routedModel
              ? t('chat.modelPicker.routedSuffix', { model: routedModel })
              : shown
            : t('chat.modelPicker.autoLabel')}
        </span>
        <span className="model-picker__chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      {message && !open ? (
        <ErrorBanner
          className="model-picker__error"
          testId="chat-model-error"
          message={message.message}
          code={message.code}
          detail={message.detail}
        />
      ) : null}
      {open ? (
        <div
          className="model-picker__menu"
          role="listbox"
          aria-label={t('chat.modelPicker.menuAria')}
        >
          <div className="model-picker__head">
            <div className="model-picker__head-main">
              <span className="model-picker__head-icon" aria-hidden="true">
                <Icon name="logo" size={14} />
              </span>
              <span className="model-picker__titles">
                <span className="model-picker__title">{t('chat.modelPicker.pickTitle')}</span>
                <span className="model-picker__provider">
                  {providerLabel ?? t('chat.modelPicker.providerDefault')}
                </span>
              </span>
            </div>
            <div className="model-picker__head-actions">
              <button
                type="button"
                className="model-picker__manage"
                data-testid="chat-model-redetect"
                disabled={loading}
                onClick={() => void loadModels()}
              >
                <Icon name="refresh" size={12} />
                {loading ? t('chat.modelPicker.detecting') : t('chat.modelPicker.redetect')}
              </button>
              <button
                type="button"
                className="model-picker__manage"
                aria-label={t('chat.modelPicker.manage')}
                onClick={() => {
                  setOpen(false);
                  requestOpenSettings('models');
                }}
              >
                <Icon name="sliders" size={12} />
                {t('chat.modelPicker.manage')}
              </button>
            </div>
          </div>
          <button
            type="button"
            role="option"
            aria-selected={value === ''}
            className={`model-picker__option${value === '' ? ' model-picker__option--active' : ''}`}
            data-testid="chat-model-option"
            onClick={() => void choose('')}
          >
            <span className="model-picker__option-main">
              <span className="model-picker__option-icon" aria-hidden="true">
                <Icon name="logo" size={11} />
              </span>
              <span className="model-picker__option-label">{t('chat.modelPicker.autoOption')}</span>
            </span>
            {value === '' ? (
              <span className="model-picker__check" aria-hidden="true">
                <Icon name="check" size={11} />
              </span>
            ) : null}
          </button>
          {routedModel ? (
            <p className="model-picker__hint" data-testid="chat-model-route-hint">
              {t('chat.modelPicker.routeHint', { model: routedModel })}
            </p>
          ) : null}
          {loading ? (
            <p className="model-picker__hint">{t('chat.modelPicker.loadingModels')}</p>
          ) : null}
          {!loading && models.length === 0 ? (
            message ? (
              <ErrorBanner
                className="model-picker__error"
                testId="chat-model-error"
                message={message.message}
                code={message.code}
                detail={message.detail}
              />
            ) : (
              <p className="model-picker__hint">{t('chat.modelPicker.noModels')}</p>
            )
          ) : null}
          {value && !models.includes(value) ? (
            <button
              type="button"
              role="option"
              aria-selected
              className="model-picker__option model-picker__option--active"
              data-testid="chat-model-option"
              onClick={() => void choose(value)}
            >
              <span className="model-picker__option-main">
                <span className="model-picker__option-icon" aria-hidden="true">
                  <Icon name="logo" size={11} />
                </span>
                <span className="model-picker__option-label">
                  {t('chat.modelPicker.savedOption', { model: value })}
                </span>
              </span>
              <span className="model-picker__check" aria-hidden="true">
                <Icon name="check" size={11} />
              </span>
            </button>
          ) : null}
          {models.map((model) => (
            <button
              key={model}
              type="button"
              role="option"
              aria-selected={value === model}
              className={`model-picker__option${value === model ? ' model-picker__option--active' : ''}`}
              data-testid="chat-model-option"
              onClick={() => void choose(model)}
            >
              <span className="model-picker__option-main">
                <span className="model-picker__option-icon" aria-hidden="true">
                  <Icon name="logo" size={11} />
                </span>
                <span className="model-picker__option-label">{model}</span>
              </span>
              {value === model ? (
                <span className="model-picker__check" aria-hidden="true">
                  <Icon name="check" size={11} />
                </span>
              ) : null}
            </button>
          ))}
          {message && models.length > 0 ? (
            <ErrorBanner
              className="model-picker__error"
              testId="chat-model-error"
              message={message.message}
              code={message.code}
              detail={message.detail}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
