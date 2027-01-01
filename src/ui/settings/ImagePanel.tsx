import { filterImageModels } from '@kernel';
import { IMAGE_SIZE_OPTIONS } from '@services';
import type { ImageService, SettingsService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { SettingsCard } from './SettingsCard';
import { SettingsEffectBadge } from './SettingsEffectBadge';
import { SettingsNumberInput } from './SettingsNumberInput';
import { keyStatusLabel, useSecretKey } from './useSecretKey';
import type { ConfigFormState } from './useConfigForm';

export interface ImagePanelProps {
  settings?: SettingsService;
  image?: ImageService;
  config: ConfigFormState;
}

/** 图像生成设置：服务与模型参数直接展示，Key 与保存栏常驻下方。 */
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
      <section className="settings-card" data-search-anchor="card-image-service">
        <div className="settings-card__head">
          <div className="settings-card__title-row">
            <h3 className="settings-card__title">{t('settings.image.title')}</h3>
            <SettingsEffectBadge effect="save" />
          </div>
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
            <select
              className="input input--select"
              aria-label={t('settings.image.countAria')}
              data-testid="image-count"
              value={values.imageCount}
              onChange={(event) => config.update({ imageCount: Number(event.target.value) || 1 })}
            >
              {[1, 2, 3, 4].map((count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>{t('settings.image.timeoutLabel')}</span>
            <SettingsNumberInput
              min={10}
              max={300}
              ariaLabel={t('settings.image.timeoutAria')}
              testId="image-timeout"
              disabled={config.saving}
              value={Math.round(values.imageTimeoutMs / 1000)}
              onChange={(seconds) => config.update({ imageTimeoutMs: seconds * 1000 })}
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
        {error ? (
          <ErrorBanner message={error.message} code={error.code} detail={error.detail} />
        ) : null}
        <p className="settings-hint">{t('settings.image.hint')}</p>
      </section>
      {settings ? (
        <SettingsCard
          anchor="card-image-key"
          testId="settings-card-image-key"
          title={t('settings.image.keyCardTitle')}
          desc={t('settings.image.keyCardDesc')}
          effect="save"
        >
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
                {key.message || t('settings.image.keyHint')}
              </p>
            )}
          </div>
        </SettingsCard>
      ) : null}
    </div>
  );
}
