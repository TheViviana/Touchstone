import { describeError, toTouchstoneError } from '@kernel';
import type { Locale, MessageKey, OnboardingPref } from '@kernel';
import type { AppConfigValues, DiagnosticsService, SettingsService } from '@services';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import type { PrefStorage } from '../settings/prefs';
import { writeOnboardingPref } from '../settings/prefs';
import { keyStatusLabel, useSecretKey } from '../settings/useSecretKey';

/** oMLX 默认服务地址：与配置端口 / model-providers 的默认值保持一致，不在这里另改默认。 */
const DEFAULT_ONBOARDING_LLM_URL = 'http://127.0.0.1:8000';

type Step = 1 | 2 | 3;
type ProbeStatus = 'idle' | 'testing' | 'ok' | 'fail';

interface ProbeMessage {
  key: MessageKey;
  params?: Readonly<Record<string, string | number>>;
}

interface ProbeState {
  status: ProbeStatus;
  message: ProbeMessage | null;
}

export interface OnboardingWizardProps {
  /** 已加载的完整配置；未注入设置服务或读取失败时为 null（不保存，仅本地展示）。 */
  initialConfig?: AppConfigValues | null;
  settings?: SettingsService;
  diagnostics?: DiagnosticsService;
  /** 偏好存储注入（测试用）：不传走界面层唯一入口 prefs.ts 的 localStorage。 */
  storage?: PrefStorage | null;
  onClose: (result: OnboardingPref) => void;
}

const STEP_KEYS: Record<Step, MessageKey> = {
  1: 'staging.onboarding.step1',
  2: 'staging.onboarding.step2',
  3: 'staging.onboarding.step3',
};

function errorMessage(error: unknown, locale: Locale): string {
  const mapped = toTouchstoneError(error);
  return describeError(mapped.code, locale).message;
}

/**
 * 首次配置向导（T4 · E2，ADR 0076）：三步（模型服务 / 工作区与存储 / 开始使用），
 * 任一时刻可跳过（标记 skipped）或完成（标记 done）；保存走既有设置服务与 useSecretKey，不写死密钥、不新增后端命令。
 */
export function OnboardingWizard({
  initialConfig,
  settings,
  diagnostics,
  storage,
  onClose,
}: OnboardingWizardProps) {
  const t = useT();
  const locale = useLocale();
  const [step, setStep] = useState<Step>(1);
  const [config, setConfig] = useState<AppConfigValues | null>(initialConfig ?? null);
  const [url, setUrl] = useState(
    (initialConfig?.llmUrl ?? '').trim() || DEFAULT_ONBOARDING_LLM_URL,
  );
  const [probe, setProbe] = useState<ProbeState>({ status: 'idle', message: null });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<ErrorDisplay | null>(null);
  const [savedNote, setSavedNote] = useState(false);
  const key = useSecretKey(settings, 'llm');
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const close = useCallback(
    (result: OnboardingPref) => {
      writeOnboardingPref(result, storage);
      onClose(result);
    },
    [onClose, storage],
  );

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close('skipped');
    };
    const onPointerDown = (event: PointerEvent) => {
      if (dialogRef.current && !dialogRef.current.contains(event.target as Node)) {
        close('skipped');
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [close]);

  async function saveUrl(): Promise<boolean> {
    const trimmed = url.trim();
    if (!settings || !config || trimmed === '' || trimmed === config.llmUrl) return true;
    const saved = await settings.saveConfig({ ...config, llmUrl: trimmed });
    setConfig(saved);
    setSavedNote(true);
    return true;
  }

  async function probeConnection(): Promise<void> {
    if (probe.status === 'testing') return;
    setProbe({ status: 'testing', message: { key: 'staging.onboarding.probe.testing' } });
    try {
      await saveUrl();
    } catch (error) {
      setProbe({
        status: 'fail',
        message: {
          key: 'staging.onboarding.probe.saveFailed',
          params: { message: errorMessage(error, locale) },
        },
      });
      return;
    }
    try {
      if (diagnostics) {
        const snapshot = await diagnostics.snapshot();
        const llm = snapshot.services.find((service) => service.id === 'llm');
        if (!llm) {
          setProbe({
            status: 'fail',
            message: { key: 'staging.onboarding.probe.noServiceStatus' },
          });
        } else if (llm.status === 'ok') {
          setProbe({
            status: 'ok',
            message: { key: 'staging.onboarding.probe.connected', params: { detail: llm.detail } },
          });
        } else {
          setProbe({
            status: 'fail',
            message: { key: 'staging.onboarding.probe.failed', params: { detail: llm.detail } },
          });
        }
      } else if (settings?.listLlmModels) {
        const models = await settings.listLlmModels();
        setProbe({
          status: 'ok',
          message: {
            key: 'staging.onboarding.probe.modelsFound',
            params: { count: models.length },
          },
        });
      } else {
        setProbe({
          status: 'fail',
          message: { key: 'staging.onboarding.probe.unavailable' },
        });
      }
    } catch (error) {
      setProbe({
        status: 'fail',
        message: {
          key: 'staging.onboarding.probe.failed',
          params: { detail: errorMessage(error, locale) },
        },
      });
    }
  }

  async function goNext(): Promise<void> {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await saveUrl();
    } catch (error) {
      setSaveError(errorDisplay(error, t, 'staging.onboarding.saveFailed', locale));
    } finally {
      setSaving(false);
    }
    setStep(2);
  }

  const savedUrl = (config?.llmUrl ?? '').trim() || url.trim();
  const workspaceText =
    (config?.workspace ?? '').trim() || t('staging.onboarding.defaultWorkspace');

  return (
    <div className="settings-overlay onboarding-overlay" data-testid="onboarding-overlay">
      <div
        className="onboarding-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('staging.onboarding.title')}
        data-testid="onboarding"
        ref={dialogRef}
      >
        <header className="onboarding__head">
          <div>
            <p className="onboarding__eyebrow">
              {t('staging.onboarding.eyebrow', { step, label: t(STEP_KEYS[step]) })}
            </p>
            <h2 className="onboarding__title" tabIndex={-1} ref={titleRef}>
              {t('staging.onboarding.title')}
            </h2>
          </div>
          <button
            type="button"
            className="button button--ghost onboarding__close"
            aria-label={t('staging.onboarding.closeAria')}
            data-testid="onboarding-close"
            onClick={() => close('skipped')}
          >
            ×
          </button>
        </header>

        {saveError ? (
          <ErrorBanner
            className="onboarding__error"
            testId="onboarding-save-error"
            message={saveError.message}
            code={saveError.code}
            detail={saveError.detail}
          />
        ) : null}

        {step === 1 ? (
          <div className="onboarding__body" data-testid="onboarding-step-1">
            <p className="settings-hint">
              {t('staging.onboarding.step1.hintPrefix')}
              <code>{DEFAULT_ONBOARDING_LLM_URL}</code>
              {t('staging.onboarding.step1.hintSuffix')}
            </p>
            <label className="settings-field">
              <span>{t('staging.onboarding.llmUrlLabel')}</span>
              <input
                className="input"
                aria-label={t('staging.onboarding.llmUrlLabel')}
                data-testid="onboarding-llm-url"
                placeholder={DEFAULT_ONBOARDING_LLM_URL}
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  setProbe({ status: 'idle', message: null });
                  setSavedNote(false);
                }}
              />
            </label>
            <div className="onboarding__key-row">
              <label className="settings-field onboarding__key-field">
                <span>{t('staging.onboarding.apiKeyLabel')}</span>
                <input
                  className="input"
                  type="password"
                  aria-label="API Key"
                  data-testid="onboarding-api-key"
                  placeholder={t('staging.onboarding.apiKeyPlaceholder')}
                  value={key.draft}
                  onChange={(event) => key.setDraft(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="button button--ghost"
                data-testid="onboarding-save-key"
                disabled={!settings || key.busy || key.draft.trim() === ''}
                onClick={() => void key.save()}
              >
                {key.busy ? t('staging.onboarding.saving') : t('staging.onboarding.saveKey')}
              </button>
            </div>
            <p className="settings-hint" data-testid="onboarding-key-status">
              {t('staging.onboarding.keyStatus', { status: keyStatusLabel(key.status, t) })}
              {key.message ? ` · ${key.message}` : ''}
            </p>
            <div className="settings-inline-actions">
              <button
                type="button"
                className="button button--ghost"
                data-testid="onboarding-probe-button"
                disabled={probe.status === 'testing'}
                onClick={() => void probeConnection()}
              >
                {probe.status === 'testing'
                  ? t('staging.onboarding.probe.testing')
                  : t('staging.onboarding.probe.button')}
              </button>
              {probe.status !== 'idle' ? (
                <span
                  className="settings-hint"
                  role="status"
                  data-testid="onboarding-probe-result"
                  data-probe-status={probe.status}
                >
                  {probe.message ? t(probe.message.key, probe.message.params) : ''}
                </span>
              ) : null}
            </div>
            {savedNote ? (
              <p className="settings-hint" role="status" data-testid="onboarding-saved-note">
                {t('staging.onboarding.urlSaved')}
              </p>
            ) : null}
            {!settings ? (
              <p className="settings-hint" data-testid="onboarding-settings-hint">
                {t('staging.onboarding.noSettingsHint')}
              </p>
            ) : null}
            <div className="onboarding__actions">
              <button
                type="button"
                className="button button--ghost"
                data-testid="onboarding-later"
                onClick={() => setStep(2)}
              >
                {t('staging.onboarding.later')}
              </button>
              <button
                type="button"
                className="button button--accent"
                data-testid="onboarding-next"
                disabled={saving}
                onClick={() => void goNext()}
              >
                {saving ? t('staging.onboarding.saving') : t('staging.onboarding.next')}
              </button>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="onboarding__body" data-testid="onboarding-step-2">
            <p className="settings-hint">{t('staging.onboarding.step2.localOnly')}</p>
            <p className="settings-hint">
              {t('staging.onboarding.step2.workspacePrefix')}
              <code data-testid="onboarding-workspace">{workspaceText}</code>
            </p>
            <div className="onboarding__actions">
              <button
                type="button"
                className="button button--ghost"
                data-testid="onboarding-prev"
                onClick={() => setStep(1)}
              >
                {t('staging.onboarding.prev')}
              </button>
              <button
                type="button"
                className="button button--accent"
                data-testid="onboarding-next"
                onClick={() => setStep(3)}
              >
                {t('staging.onboarding.next')}
              </button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="onboarding__body" data-testid="onboarding-step-3">
            <p className="settings-hint">{t('staging.onboarding.step3.ready')}</p>
            <ul className="onboarding__summary">
              <li data-testid="onboarding-summary-url">
                {t('staging.onboarding.step3.urlPrefix')}
                <code>{savedUrl || t('staging.onboarding.step3.urlUnset')}</code>
              </li>
              <li data-testid="onboarding-summary-key">
                {t('staging.onboarding.keyStatus', { status: keyStatusLabel(key.status, t) })}
              </li>
              <li>
                {t('staging.onboarding.step3.workspacePrefix')}
                <code>{workspaceText}</code>
              </li>
            </ul>
            <p className="settings-hint">{t('staging.onboarding.step3.note')}</p>
            <div className="onboarding__actions">
              <button
                type="button"
                className="button button--ghost"
                data-testid="onboarding-prev"
                onClick={() => setStep(2)}
              >
                {t('staging.onboarding.prev')}
              </button>
              <button
                type="button"
                className="button button--accent"
                data-testid="onboarding-finish"
                onClick={() => close('done')}
              >
                {t('staging.onboarding.step3')}
              </button>
            </div>
          </div>
        ) : null}

        <footer className="onboarding__foot">
          <button
            type="button"
            className="button button--ghost"
            data-testid="onboarding-skip"
            onClick={() => close('skipped')}
          >
            {t('staging.onboarding.skip')}
          </button>
        </footer>
      </div>
    </div>
  );
}
