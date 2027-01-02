import type { DiagnosticsService, HealthState, SettingsService } from '@services';
import { useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { SettingsEffectBadge } from './SettingsEffectBadge';
import { SettingsSegmented } from './SettingsSegmented';
import type { ConfigFormState } from './useConfigForm';
import { keyStatusLabel, useSecretKey } from './useSecretKey';

export interface ImportPanelProps {
  settings?: SettingsService;
  diagnostics?: DiagnosticsService;
  config: ConfigFormState;
  /** 同一分区已有配置小节展示不可用提示时隐藏重复内容。 */
  hideUnavailable?: boolean;
}

/** 导入与解析：默认 PDF 引擎、MinerU 本地档位/OCR，以及官方 API 模式与上传授权。 */
export function ImportPanel({
  settings,
  diagnostics,
  config,
  hideUnavailable = false,
}: ImportPanelProps) {
  const t = useT();
  const locale = useLocale();
  const key = useSecretKey(settings, 'mineru');
  const [probeBusy, setProbeBusy] = useState(false);
  const [probeMessage, setProbeMessage] = useState('');
  const [probeError, setProbeError] = useState<ErrorDisplay | null>(null);
  const values = config.values;
  const official = values?.mineruMode === 'official';
  const mineruNeeded = values
    ? values.pdfEngine !== 'builtin' || values.imageEngine !== 'builtin'
    : false;

  if (!values && hideUnavailable) {
    return <div className="settings-panel" data-testid="settings-panel-import" />;
  }

  function statusLabel(status: HealthState): string {
    if (status === 'ok') return t('settings.import.probeOk');
    if (status === 'warn') return t('settings.import.probeWarn');
    return t('settings.import.probeOff');
  }

  async function probe(): Promise<void> {
    if (!diagnostics || probeBusy) return;
    setProbeBusy(true);
    setProbeMessage('');
    setProbeError(null);
    try {
      const snapshot = await diagnostics.snapshot();
      const mineru = snapshot.services.find((service) => service.id === 'mineru');
      setProbeMessage(
        mineru
          ? t('settings.import.probeResult', {
              name: mineru.name,
              status: statusLabel(mineru.status),
              detail: mineru.detail,
            })
          : t('settings.import.probeNotFound'),
      );
    } catch (cause) {
      setProbeError(errorDisplay(cause, t, 'settings.import.probeFailed', locale));
    } finally {
      setProbeBusy(false);
    }
  }

  return (
    <div className="settings-panel" data-testid="settings-panel-import">
      <section className="settings-card" data-search-anchor="card-import-parsing">
        <div className="settings-card__head">
          <div className="settings-card__title-row">
            <h3 className="settings-card__title">{t('settings.import.title')}</h3>
            <SettingsEffectBadge effect="restart" />
          </div>
          <p className="settings-card__desc">{t('settings.import.desc')}</p>
        </div>
        {values ? (
          <div className="settings-form-grid">
            <label className="settings-field">
              <span>{t('settings.import.engineLabel')}</span>
              <select
                className="input input--select"
                aria-label={t('settings.import.engineAria')}
                value={values.pdfEngine}
                disabled={config.saving}
                onChange={(event) =>
                  config.update({ pdfEngine: event.target.value as typeof values.pdfEngine })
                }
              >
                <option value="builtin">{t('settings.import.engineBuiltin')}</option>
                <option value="auto">{t('settings.import.pdfEngineAuto')}</option>
                <option value="mineru">{t('settings.import.engineMineru')}</option>
              </select>
              <small className="settings-hint">{t('settings.import.pdfEngineHint')}</small>
            </label>
            <label className="settings-field">
              <span>{t('settings.import.imageEngineLabel')}</span>
              <select
                className="input input--select"
                aria-label={t('settings.import.imageEngineAria')}
                value={values.imageEngine}
                disabled={config.saving}
                onChange={(event) =>
                  config.update({ imageEngine: event.target.value as typeof values.imageEngine })
                }
              >
                <option value="builtin">{t('settings.import.imageEngineBuiltin')}</option>
                <option value="auto">{t('settings.import.engineAuto')}</option>
                <option value="mineru">{t('settings.import.engineMineru')}</option>
              </select>
              <small className="settings-hint">{t('settings.import.imageEngineHint')}</small>
            </label>
            {mineruNeeded ? (
              <>
                <label className="settings-field settings-field--wide">
                  <span>{t('settings.import.binLabel')}</span>
                  <input
                    className="input"
                    aria-label={t('settings.import.binAria')}
                    placeholder="/opt/homebrew/bin/mineru-kit"
                    value={values.mineruBin}
                    disabled={config.saving}
                    onChange={(event) => config.update({ mineruBin: event.target.value })}
                  />
                  <small className="settings-hint">{t('settings.import.binHint')}</small>
                </label>
                <label className="settings-field">
                  <span>{t('settings.import.tierLabel')}</span>
                  <select
                    className="input input--select"
                    aria-label={t('settings.import.tierAria')}
                    value={values.mineruTier}
                    disabled={config.saving}
                    onChange={(event) =>
                      config.update({
                        mineruTier: event.target.value as typeof values.mineruTier,
                      })
                    }
                  >
                    <option value="flash">{t('settings.import.tierFlash')}</option>
                    <option value="basic">{t('settings.import.tierBasic')}</option>
                    <option value="standard">{t('settings.import.tierStandard')}</option>
                    <option value="advanced">{t('settings.import.tierAdvanced')}</option>
                  </select>
                </label>
                <label className="settings-field">
                  <span>{t('settings.import.ocrLabel')}</span>
                  <select
                    className="input input--select"
                    aria-label={t('settings.import.ocrAria')}
                    value={values.mineruOcrMode}
                    disabled={config.saving}
                    onChange={(event) =>
                      config.update({
                        mineruOcrMode: event.target.value as typeof values.mineruOcrMode,
                      })
                    }
                  >
                    <option value="auto">{t('settings.import.ocrAuto')}</option>
                    <option value="txt">{t('settings.import.ocrTxt')}</option>
                    <option value="ocr">{t('settings.import.ocrOcr')}</option>
                  </select>
                </label>
              </>
            ) : (
              <p className="settings-hint settings-field--wide">
                {t('settings.import.builtinHint')}
              </p>
            )}
          </div>
        ) : (
          <p className="settings-hint">
            {config.loading
              ? t('settings.import.loadingConfig')
              : config.error || t('settings.import.noConfig')}
          </p>
        )}
        {values && mineruNeeded ? (
          <>
            <p className="settings-hint">{t('settings.import.ocrHint')}</p>
            <p className="settings-hint" data-testid="mineru-version-hint">
              {t('settings.import.versionHint')}
            </p>
          </>
        ) : null}
        {diagnostics ? (
          <>
            <div className="settings-inline-actions">
              <button
                type="button"
                className="button button--ghost"
                disabled={probeBusy}
                onClick={() => void probe()}
              >
                {probeBusy ? t('settings.import.probeBusy') : t('settings.import.probe')}
              </button>
              {probeMessage ? (
                <span className="settings-hint" role="status">
                  {probeMessage}
                </span>
              ) : null}
            </div>
            {probeError ? (
              <ErrorBanner
                message={probeError.message}
                code={probeError.code}
                detail={probeError.detail}
              />
            ) : null}
          </>
        ) : null}
      </section>

      {values ? (
        <section className="settings-card" data-search-anchor="card-import-official">
          <div className="settings-card__head">
            <h3 className="settings-card__title">{t('settings.import.officialTitle')}</h3>
            <p className="settings-card__desc">{t('settings.import.officialDesc')}</p>
          </div>
          <SettingsSegmented
            ariaLabel={t('settings.import.modeGroupAria')}
            value={official ? 'official' : 'local'}
            onChange={(mineruMode) => config.update({ mineruMode })}
            options={[
              { id: 'local', label: t('settings.import.modeLocal') },
              { id: 'official', label: t('settings.import.modeOfficial') },
            ]}
          />
          {official ? (
            <>
              <label className="settings-switch">
                <input
                  type="checkbox"
                  aria-label={t('settings.import.consentAria')}
                  checked={values.mineruUploadConsent}
                  disabled={config.saving}
                  onChange={(event) => config.update({ mineruUploadConsent: event.target.checked })}
                />
                <span>
                  <span className="settings-switch__title">
                    {t('settings.import.consentTitle')}
                  </span>
                  <span className="settings-switch__desc">{t('settings.import.consentDesc')}</span>
                </span>
              </label>
              {settings ? (
                <div className="settings-key-block">
                  <p className="settings-key-status" data-testid="mineru-key-status">
                    {t('settings.import.keyStatus', { status: keyStatusLabel(key.status, t) })}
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
                      aria-label={t('settings.import.keyAria')}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={t('settings.import.keyPlaceholder')}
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
                        {t('settings.import.saveKey')}
                      </button>
                      <button
                        type="button"
                        className="button button--ghost"
                        disabled={key.busy || key.status !== 'configured'}
                        onClick={() => void key.clear()}
                      >
                        {t('settings.import.clearKey')}
                      </button>
                    </div>
                  </form>
                  {key.detail ? (
                    <ErrorBanner message={key.message} detail={key.detail} />
                  ) : (
                    <p className="settings-hint settings-message" role="status">
                      {key.message || t('settings.import.keyHint')}
                    </p>
                  )}
                </div>
              ) : null}
            </>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
