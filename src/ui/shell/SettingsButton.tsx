import type { DiagnosticsService, SettingsService } from '@services';
import { TRANSLATE_LANGUAGES, type TranslateLanguage } from '@kernel';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslateSettings } from '../reading/translate-settings';
import { DiagnosticsPanel } from '../settings/DiagnosticsPanel';
import { Icon } from './Icon';

type KeyStatus = 'checking' | 'configured' | 'missing' | 'error';

function keyStatusLabel(status: KeyStatus): string {
  switch (status) {
    case 'configured':
      return '已配置';
    case 'missing':
      return '未配置';
    case 'error':
      return '读取失败';
    default:
      return '检查中';
  }
}

function aiHintOf(settings: SettingsService | undefined, status: KeyStatus): string {
  if (!settings) return '复用本机 AI 端点与模型';
  if (status === 'configured') return '复用本机 AI 端点与模型';
  if (status === 'checking') return '正在检查 oMLX API Key…';
  if (status === 'error') return '无法读取本地 API Key 存储，请重新保存';
  return '需先在下方「模型与密钥」保存 oMLX API Key';
}

export interface SettingsButtonProps {
  /** 桌面宿主注入的本地密钥服务；未注入（浏览器预览/组件测试）时不显示密钥分区。 */
  settings?: SettingsService;
  /** 组合根注入的诊断服务；注入后在设置浮层显示系统状态与诊断分区。 */
  diagnostics?: DiagnosticsService;
}

/**
 * 左下角设置入口：设置属于低频全局操作，放在导航卡底部比顶栏更符合使用习惯。
 * 翻译方式与目标语言改动即保存；桌面端额外提供「模型与密钥」分区（ADR 0036），
 * API Key 只写不读：界面只显示是否已配置，不显示已保存的值。
 */
export function SettingsButton({ settings, diagnostics }: SettingsButtonProps = {}) {
  const [open, setOpen] = useState(false);
  const [settingsState, updateSettings] = useTranslateSettings();
  const [keyStatus, setKeyStatus] = useState<KeyStatus>('checking');
  const [keyDraft, setKeyDraft] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyMessage, setKeyMessage] = useState('');
  const scope = useRef<HTMLDivElement | null>(null);

  const refreshKeyStatus = useCallback(async () => {
    if (!settings) return;
    try {
      const next = await settings.llmKeyStatus();
      setKeyStatus(next === 'configured' ? 'configured' : 'missing');
    } catch {
      setKeyStatus('error');
    }
  }, [settings]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!scope.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !settings) return;
    setKeyMessage('');
    void refreshKeyStatus();
  }, [open, settings, refreshKeyStatus]);

  const aiDisabled = settings !== undefined && keyStatus !== 'configured';

  async function saveKey(): Promise<void> {
    if (!settings || keyBusy) return;
    setKeyBusy(true);
    setKeyMessage('');
    try {
      await settings.saveLlmKey(keyDraft);
      setKeyDraft('');
      setKeyStatus('configured');
      setKeyMessage('API Key 已保存到本地凭据文件');
    } catch (error) {
      setKeyMessage(error instanceof Error ? error.message : '保存 API Key 失败');
    } finally {
      setKeyBusy(false);
    }
  }

  async function clearKey(): Promise<void> {
    if (!settings || keyBusy) return;
    setKeyBusy(true);
    setKeyMessage('');
    try {
      await settings.clearLlmKey();
      setKeyStatus('missing');
      setKeyMessage('已清除本地保存的 API Key');
    } catch (error) {
      setKeyMessage(error instanceof Error ? error.message : '清除 API Key 失败');
    } finally {
      setKeyBusy(false);
    }
  }

  return (
    <div className="nav-settings" ref={scope}>
      <button
        type="button"
        className="left-nav__item"
        aria-label="设置"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="设置"
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="sliders" size={18} />
      </button>
      {open && (
        <div className="nav-settings__pop" role="dialog" aria-label="设置">
          <p className="nav-settings__title">翻译</p>
          <fieldset className="nav-settings__group">
            <legend className="nav-settings__legend">翻译方式</legend>
            <label className="nav-settings__option">
              <input
                type="radio"
                name="translate-mode"
                checked={settingsState.mode === 'ai'}
                disabled={aiDisabled}
                onChange={() => updateSettings({ mode: 'ai' })}
              />
              <span>
                <span className="nav-settings__option-title">AI 翻译</span>
                <span className="nav-settings__option-desc">{aiHintOf(settings, keyStatus)}</span>
              </span>
            </label>
            <label className="nav-settings__option">
              <input
                type="radio"
                name="translate-mode"
                checked={settingsState.mode === 'online'}
                onChange={() => updateSettings({ mode: 'online' })}
              />
              <span>
                <span className="nav-settings__option-title">联网翻译</span>
                <span className="nav-settings__option-desc">Google，失败回退 MyMemory</span>
              </span>
            </label>
          </fieldset>
          <label className="nav-settings__field" htmlFor="translate-target-lang">
            <span>目标语言</span>
            <select
              id="translate-target-lang"
              className="input input--select"
              value={settingsState.targetLang}
              onChange={(event) =>
                updateSettings({ targetLang: event.target.value as TranslateLanguage })
              }
            >
              {TRANSLATE_LANGUAGES.map((language) => (
                <option key={language} value={language}>
                  {language}
                </option>
              ))}
            </select>
          </label>
          {settings && (
            <>
              <p className="nav-settings__title nav-settings__title--spaced">模型与密钥</p>
              <p className="nav-settings__key-status" data-testid="llm-key-status">
                oMLX API Key：{keyStatusLabel(keyStatus)}
              </p>
              <form
                className="nav-settings__key-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveKey();
                }}
              >
                <input
                  id="omlx-api-key"
                  className="input"
                  type="password"
                  aria-label="oMLX API Key"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="粘贴 oMLX API Key"
                  value={keyDraft}
                  disabled={keyBusy}
                  onChange={(event) => setKeyDraft(event.target.value)}
                />
                <div className="nav-settings__actions">
                  <button
                    type="submit"
                    className="button button--ghost"
                    disabled={keyBusy || keyDraft.trim() === ''}
                  >
                    保存
                  </button>
                  <button
                    type="button"
                    className="button button--ghost"
                    disabled={keyBusy || keyStatus !== 'configured'}
                    onClick={() => void clearKey()}
                  >
                    清除
                  </button>
                </div>
              </form>
              <p className="nav-settings__hint nav-settings__message" role="status">
                {keyMessage ||
                  'Key 只保存在本机应用配置目录的凭据文件中（仅当前用户可读），不会写入工作区或页面存储。'}
              </p>
            </>
          )}
          {diagnostics && <DiagnosticsPanel diagnostics={diagnostics} />}
        </div>
      )}
    </div>
  );
}
