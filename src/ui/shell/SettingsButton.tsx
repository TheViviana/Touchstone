import { useEffect, useRef, useState } from 'react';
import { TRANSLATE_LANGUAGES, type TranslateLanguage } from '@kernel';
import { useTranslateSettings } from '../reading/translate-settings';
import { Icon } from './Icon';

/**
 * 左下角设置入口：设置属于低频全局操作，放在导航卡底部比顶栏更符合使用习惯。
 * 当前开放翻译设置（方式 + 默认目标语言），改动即保存；浮层向右展开，避免被
 * 52px 导航卡裁掉。
 */
export function SettingsButton() {
  const [open, setOpen] = useState(false);
  const [settings, updateSettings] = useTranslateSettings();
  const scope = useRef<HTMLDivElement | null>(null);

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
                checked={settings.mode === 'ai'}
                onChange={() => updateSettings({ mode: 'ai' })}
              />
              <span>
                <span className="nav-settings__option-title">AI 翻译</span>
                <span className="nav-settings__option-desc">复用本机 AI 端点与模型</span>
              </span>
            </label>
            <label className="nav-settings__option">
              <input
                type="radio"
                name="translate-mode"
                checked={settings.mode === 'online'}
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
              value={settings.targetLang}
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
        </div>
      )}
    </div>
  );
}
