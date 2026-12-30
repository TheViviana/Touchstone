import { filterImageModels } from '@kernel';
import { IMAGE_SIZE_OPTIONS } from '@services';
import type { ImageService, SettingsService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { keyStatusLabel, useSecretKey } from './useSecretKey';
import type { ConfigFormState } from './useConfigForm';

export interface ImagePanelProps {
  settings?: SettingsService;
  image?: ImageService;
  config: ConfigFormState;
}

/** 图像生成设置：OpenAI 兼容服务地址、凭据、自动发现的图像模型与默认参数。 */
export function ImagePanel({ settings, image, config }: ImagePanelProps) {
  const t = useT();
  const locale = useLocale();
  const key = useSecretKey(settings, 'image');
  const values = config.values;
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<ErrorDisplay | null>(null);
  const [notice, setNotice] = useState('');

  const discover = useCallback(async () => {
    if (!image) return;
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      const list = await image.listModels();
      setModels(list);
      const filtered = filterImageModels(list);
      setMessage(
        filtered.length > 0
          ? t('settings.image.discoverFound', { count: filtered.length, total: list.length })
          : t('settings.image.discoverNone', { count: list.length }),
      );
    } catch (cause) {
      setModels([]);
      setError(errorDisplay(cause, t, 'settings.image.discoverFailed', locale));
    } finally {
      setBusy(false);
    }
  }, [image, t, locale]);

  useEffect(() => {
    void discover();
  }, [discover]);

  async function probeConnection(): Promise<void> {
    if (!image || busy) return;
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      const result = await image.probe();
      setNotice(t('settings.image.probeOk', { model: result.model }));
    } catch (cause) {
      setError(errorDisplay(cause, t, 'settings.image.probeFailed', locale));
    } finally {
      setBusy(false);
    }
  }

  if (!values) {
    return (
      <div className="settings-panel" data-testid="settings-panel-image">
        <p className="settings-hint">
          {config.loading
            ? t('settings.image.loadingConfig')
            : config.error || t('settings.image.noConfig')}
        </p>
      </div>
    );
  }

  const imageModels = filterImageModels(models);
  const selectable =
    values.imageModel && !imageModels.includes(values.imageModel)
      ? [values.imageModel, ...imageModels]
      : imageModels;

  return (
    <div className="settings-panel" data-testid="settings-panel-image">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.image.title')}</h3>
          <p className="settings-card__desc">{t('settings.image.desc')}</p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field settings-field--wide">
            <span>{t('settings.image.urlLabel')}</span>
            <input
              className="input"
              aria-label={t('settings.image.urlAria')}
              data-testid="image-url"
              placeholder={values.llmUrl || t('settings.image.urlPlaceholder')}
              value={values.imageUrl}
              onChange={(event) => config.update({ imageUrl: event.target.value })}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.image.modelLabel')}</span>
            <select
              className="input input--select"
              aria-label={t('settings.image.modelAria')}
              data-testid="image-model"
              value={values.imageModel}
              onChange={(event) => config.update({ imageModel: event.target.value })}
            >
              <option value="">{t('settings.image.modelAuto')}</option>
              {selectable.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>{t('settings.image.sizeLabel')}</span>
            <select
              className="input input--select"
              aria-label={t('settings.image.sizeAria')}
              data-testid="image-size"
              value={values.imageSize}
              onChange={(event) => config.update({ imageSize: event.target.value })}
            >
              {IMAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>{t('settings.image.countLabel')}</span>
            <input
              className="input"
              type="number"
              min={1}
              max={4}
              aria-label={t('settings.image.countAria')}
              data-testid="image-count"
              value={values.imageCount}
              onChange={(event) => config.update({ imageCount: Number(event.target.value) || 1 })}
            />
          </label>
          <label className="settings-field">
            <span>{t('settings.image.timeoutLabel')}</span>
            <input
              className="input"
              type="number"
              min={10}
              max={300}
              aria-label={t('settings.image.timeoutAria')}
              data-testid="image-timeout"
              value={Math.round(values.imageTimeoutMs / 1000)}
              onChange={(event) =>
                config.update({ imageTimeoutMs: (Number(event.target.value) || 120) * 1000 })
              }
            />
          </label>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="image-redetect"
            disabled={!image || busy}
            onClick={() => void discover()}
          >
            {t('settings.image.redetect')}
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="image-probe"
            disabled={!image || busy}
            onClick={() => void probeConnection()}
          >
            {t('settings.image.probe')}
          </button>
          <button
            type="button"
            className="button button--accent"
            data-testid="image-save"
            disabled={config.saving}
            onClick={() => {
              setError(null);
              void config.save();
            }}
          >
            {config.saving ? t('settings.image.saving') : t('settings.image.saveConfig')}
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
            data-testid="image-probe-result"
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
        <p className="settings-hint">{t('settings.image.hint')}</p>
      </section>
      {settings ? (
        <div className="settings-key-block">
          <p className="settings-key-status" data-testid="image-key-status">
            {t('settings.image.keyStatus', { status: keyStatusLabel(key.status, t) })}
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
              aria-label={t('settings.image.keyAria')}
              autoComplete="off"
              spellCheck={false}
              placeholder={t('settings.image.keyPlaceholder')}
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
                {t('settings.image.clear')}
              </button>
            </div>
          </form>
          {key.detail ? (
            <ErrorBanner message={key.message} detail={key.detail} />
          ) : (
            <p className="settings-hint settings-message" role="status">
              {key.message || t('settings.image.keyHint')}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
