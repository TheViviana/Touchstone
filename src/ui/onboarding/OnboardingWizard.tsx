import { describeError, toTouchstoneError } from '@kernel';
import type { OnboardingPref } from '@kernel';
import type { AppConfigValues, DiagnosticsService, SettingsService } from '@services';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PrefStorage } from '../settings/prefs';
import { writeOnboardingPref } from '../settings/prefs';
import { keyStatusLabel, useSecretKey } from '../settings/useSecretKey';

/** oMLX 默认服务地址：与配置端口 / model-providers 的默认值保持一致，不在这里另改默认。 */
export const DEFAULT_ONBOARDING_LLM_URL = 'http://127.0.0.1:8000';

type Step = 1 | 2 | 3;
type ProbeStatus = 'idle' | 'testing' | 'ok' | 'fail';

interface ProbeState {
  status: ProbeStatus;
  message: string;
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

const STEP_LABEL: Record<Step, string> = {
  1: '模型服务',
  2: '工作区与存储',
  3: '开始使用',
};

function errorMessage(error: unknown): string {
  const mapped = toTouchstoneError(error);
  return describeError(mapped.code).message;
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
  const [step, setStep] = useState<Step>(1);
  const [config, setConfig] = useState<AppConfigValues | null>(initialConfig ?? null);
  const [url, setUrl] = useState(
    (initialConfig?.llmUrl ?? '').trim() || DEFAULT_ONBOARDING_LLM_URL,
  );
  const [probe, setProbe] = useState<ProbeState>({ status: 'idle', message: '' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedNote, setSavedNote] = useState('');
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
    setSavedNote('服务地址已保存');
    return true;
  }

  async function probeConnection(): Promise<void> {
    if (probe.status === 'testing') return;
    setProbe({ status: 'testing', message: '检测中…' });
    try {
      await saveUrl();
    } catch (error) {
      setProbe({ status: 'fail', message: `保存地址失败：${errorMessage(error)}` });
      return;
    }
    try {
      if (diagnostics) {
        const snapshot = await diagnostics.snapshot();
        const llm = snapshot.services.find((service) => service.id === 'llm');
        if (!llm) {
          setProbe({ status: 'fail', message: '连接失败：未返回模型服务状态' });
        } else if (llm.status === 'ok') {
          setProbe({ status: 'ok', message: `连接成功：${llm.detail}` });
        } else {
          setProbe({ status: 'fail', message: `连接失败：${llm.detail}` });
        }
      } else if (settings?.listLlmModels) {
        const models = await settings.listLlmModels();
        setProbe({ status: 'ok', message: `连接成功：发现 ${models.length} 个模型` });
      } else {
        setProbe({ status: 'fail', message: '连接失败：当前环境未提供连接检测' });
      }
    } catch (error) {
      setProbe({ status: 'fail', message: `连接失败：${errorMessage(error)}` });
    }
  }

  async function goNext(): Promise<void> {
    if (saving) return;
    setSaving(true);
    setSaveError('');
    try {
      await saveUrl();
    } catch (error) {
      setSaveError(`服务地址保存失败：${errorMessage(error)}，可稍后在设置中修改`);
    } finally {
      setSaving(false);
    }
    setStep(2);
  }

  const savedUrl = (config?.llmUrl ?? '').trim() || url.trim();
  const workspaceText = (config?.workspace ?? '').trim() || '默认工作区（由应用配置决定）';

  return (
    <div className="settings-overlay onboarding-overlay" data-testid="onboarding-overlay">
      <div
        className="onboarding-modal"
        role="dialog"
        aria-modal="true"
        aria-label="首次使用引导"
        data-testid="onboarding"
        ref={dialogRef}
      >
        <header className="onboarding__head">
          <div>
            <p className="onboarding__eyebrow">
              第 {step} / 3 步 · {STEP_LABEL[step]}
            </p>
            <h2 className="onboarding__title" tabIndex={-1} ref={titleRef}>
              首次使用引导
            </h2>
          </div>
          <button
            type="button"
            className="button button--ghost onboarding__close"
            aria-label="关闭引导"
            data-testid="onboarding-close"
            onClick={() => close('skipped')}
          >
            ×
          </button>
        </header>

        {saveError ? (
          <p className="onboarding__error" role="alert" data-testid="onboarding-save-error">
            {saveError}
          </p>
        ) : null}

        {step === 1 ? (
          <div className="onboarding__body" data-testid="onboarding-step-1">
            <p className="settings-hint">
              砚用本地模型服务完成翻译、写作与问答。默认地址是 oMLX 的{' '}
              <code>{DEFAULT_ONBOARDING_LLM_URL}</code>，可以改成你自己的兼容服务地址。
            </p>
            <label className="settings-field">
              <span>模型服务地址</span>
              <input
                className="input"
                aria-label="模型服务地址"
                data-testid="onboarding-llm-url"
                placeholder={DEFAULT_ONBOARDING_LLM_URL}
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  setProbe({ status: 'idle', message: '' });
                  setSavedNote('');
                }}
              />
            </label>
            <div className="onboarding__key-row">
              <label className="settings-field onboarding__key-field">
                <span>API Key（可选，若服务要求鉴权）</span>
                <input
                  className="input"
                  type="password"
                  aria-label="API Key"
                  data-testid="onboarding-api-key"
                  placeholder="输入后点右侧保存"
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
                {key.busy ? '保存中…' : '保存 API Key'}
              </button>
            </div>
            <p className="settings-hint" data-testid="onboarding-key-status">
              API Key：{keyStatusLabel(key.status)}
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
                {probe.status === 'testing' ? '检测中…' : '检测连接'}
              </button>
              {probe.status !== 'idle' ? (
                <span
                  className="settings-hint"
                  role="status"
                  data-testid="onboarding-probe-result"
                  data-probe-status={probe.status}
                >
                  {probe.message}
                </span>
              ) : null}
            </div>
            {savedNote ? (
              <p className="settings-hint" role="status" data-testid="onboarding-saved-note">
                {savedNote}
              </p>
            ) : null}
            {!settings ? (
              <p className="settings-hint" data-testid="onboarding-settings-hint">
                当前环境不注入设置服务，本步骤不会写入配置；可跳过进入下一步。
              </p>
            ) : null}
            <div className="onboarding__actions">
              <button
                type="button"
                className="button button--ghost"
                data-testid="onboarding-later"
                onClick={() => setStep(2)}
              >
                稍后配置
              </button>
              <button
                type="button"
                className="button button--accent"
                data-testid="onboarding-next"
                disabled={saving}
                onClick={() => void goNext()}
              >
                {saving ? '保存中…' : '下一步'}
              </button>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="onboarding__body" data-testid="onboarding-step-2">
            <p className="settings-hint">
              所有内容只保存在本地工作区（你的电脑上），不会上传到云端；问答、翻译与写作只访问你配置的模型服务。
            </p>
            <p className="settings-hint">
              当前工作区：<code data-testid="onboarding-workspace">{workspaceText}</code>
            </p>
            <div className="onboarding__actions">
              <button
                type="button"
                className="button button--ghost"
                data-testid="onboarding-prev"
                onClick={() => setStep(1)}
              >
                上一步
              </button>
              <button
                type="button"
                className="button button--accent"
                data-testid="onboarding-next"
                onClick={() => setStep(3)}
              >
                下一步
              </button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="onboarding__body" data-testid="onboarding-step-3">
            <p className="settings-hint">准备就绪，可以开始写笔记了：</p>
            <ul className="onboarding__summary">
              <li data-testid="onboarding-summary-url">
                模型服务地址：<code>{savedUrl || '未配置（可稍后在设置中配置）'}</code>
              </li>
              <li data-testid="onboarding-summary-key">API Key：{keyStatusLabel(key.status)}</li>
              <li>
                本地工作区：<code>{workspaceText}</code>
              </li>
            </ul>
            <p className="settings-hint">
              模型地址、密钥与工作区随时可以在「设置」里修改；本向导不会创建笔记或写入任何用户数据。
            </p>
            <div className="onboarding__actions">
              <button
                type="button"
                className="button button--ghost"
                data-testid="onboarding-prev"
                onClick={() => setStep(2)}
              >
                上一步
              </button>
              <button
                type="button"
                className="button button--accent"
                data-testid="onboarding-finish"
                onClick={() => close('done')}
              >
                开始使用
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
            跳过，先写笔记
          </button>
        </footer>
      </div>
    </div>
  );
}
