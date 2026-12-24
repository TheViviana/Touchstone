import { useEffect } from 'react';
import {
  ACCENT_PRESETS,
  SECONDARY_PRESETS,
  applyAppearance,
  setAppearancePreferences,
  useAppearancePreferences,
  type ThemePreference,
} from './preferences';

const THEMES: readonly { id: ThemePreference; label: string }[] = [
  { id: 'light', label: '浅色' },
  { id: 'dark', label: '深色' },
  { id: 'system', label: '跟随系统' },
];

/** 外观与窗口：主题、主色/辅助色预设与液态玻璃材质，改动立即生效并写入本地偏好。 */
export function AppearancePanel() {
  const prefs = useAppearancePreferences();

  useEffect(() => {
    const resolved =
      prefs.theme === 'system'
        ? typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : prefs.theme;
    applyAppearance(prefs, resolved);
  }, [prefs]);

  return (
    <div className="settings-panel" data-testid="settings-panel-appearance">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">主题</h3>
          <p className="settings-card__desc">默认浅色；深色与跟随系统随时可切换。</p>
        </div>
        <div className="settings-choice-row" role="radiogroup" aria-label="主题">
          {THEMES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={prefs.theme === item.id}
              className="settings-choice"
              onClick={() => setAppearancePreferences({ theme: item.id })}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">主色</h3>
          <p className="settings-card__desc">用于主按钮、选中态与焦点；默认保持现有橙色不变。</p>
        </div>
        <div className="settings-swatches" role="radiogroup" aria-label="主色">
          {ACCENT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={prefs.accent === preset.id}
              aria-label={`主色：${preset.label}`}
              className="settings-swatch"
              onClick={() => setAppearancePreferences({ accent: preset.id })}
            >
              <span
                className="settings-swatch__dot"
                style={{ background: preset.light.accent }}
                aria-hidden="true"
              />
              <span className="settings-swatch__label">{preset.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">辅助色</h3>
          <p className="settings-card__desc">
            用于链接、标签与图谱推断边；不会改变成功、警告、危险等状态色。
          </p>
        </div>
        <div className="settings-swatches" role="radiogroup" aria-label="辅助色">
          {SECONDARY_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={prefs.secondary === preset.id}
              aria-label={`辅助色：${preset.label}`}
              className="settings-swatch"
              onClick={() => setAppearancePreferences({ secondary: preset.id })}
            >
              <span
                className="settings-swatch__dot"
                style={{ background: preset.light }}
                aria-hidden="true"
              />
              <span className="settings-swatch__label">{preset.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="settings-card">
        <label className="settings-switch">
          <input
            type="checkbox"
            checked={prefs.material}
            onChange={(event) => setAppearancePreferences({ material: event.target.checked })}
          />
          <span>
            <span className="settings-switch__title">液态玻璃材质</span>
            <span className="settings-switch__desc">
              为设置窗口与浮层增加半透明模糊、边缘高光和背景透色；默认关闭，正文与编辑区保持零装饰。
            </span>
          </span>
        </label>
      </section>

      <section className="settings-card settings-preview" aria-label="配色预览">
        <button type="button" className="button button--accent" tabIndex={-1}>
          主按钮
        </button>
        <span className="settings-preview__link">辅助色链接 / 标签</span>
        <span className="settings-preview__tag">标签</span>
      </section>
    </div>
  );
}
