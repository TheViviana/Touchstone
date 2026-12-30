import type { MessageKey } from '@kernel';
import { useT } from '../i18n/locale-context';
import {
  EDITOR_FONT_SIZES,
  EDITOR_LINE_HEIGHTS,
  READING_WIDTHS,
  setEditorPreferences,
  useEditorPreferences,
  type ViewPreference,
} from './preferences';
import { removePref } from './prefs';

const VIEWS: readonly { id: ViewPreference; labelKey: MessageKey; hintKey: MessageKey }[] = [
  { id: 'edit', labelKey: 'settings.editor.view.edit', hintKey: 'settings.editor.view.editHint' },
  {
    id: 'split',
    labelKey: 'settings.editor.view.split',
    hintKey: 'settings.editor.view.splitHint',
  },
  { id: 'read', labelKey: 'settings.editor.view.read', hintKey: 'settings.editor.view.readHint' },
];

const WIDTH_KEYS: Readonly<Record<number, MessageKey>> = {
  680: 'settings.editor.width.680',
  780: 'settings.editor.width.780',
  900: 'settings.editor.width.900',
};

function changeDefaultView(view: ViewPreference): void {
  setEditorPreferences({ defaultView: view });
  // 清掉上次视图缓存，下一次打开笔记时使用新的默认视图。
  removePref('touchstone.view');
}

/** 笔记与编辑设置：默认视图、字号、行高、行号与阅读栏宽；即时预览并落本地偏好。 */
export function EditorPanel() {
  const t = useT();
  const prefs = useEditorPreferences();

  return (
    <div className="settings-panel" data-testid="settings-panel-editor">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.editor.defaultViewTitle')}</h3>
          <p className="settings-card__desc">{t('settings.editor.defaultViewDesc')}</p>
        </div>
        <div
          className="settings-choice-row"
          role="radiogroup"
          aria-label={t('settings.editor.defaultViewGroup')}
        >
          {VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={prefs.defaultView === item.id}
              aria-label={t(item.labelKey)}
              title={t(item.hintKey)}
              className="settings-choice"
              onClick={() => changeDefaultView(item.id)}
            >
              {t(item.labelKey)}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.editor.typographyTitle')}</h3>
          <p className="settings-card__desc">{t('settings.editor.typographyDesc')}</p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field">
            <span>{t('settings.editor.fontSize')}</span>
            <select
              className="input input--select"
              aria-label={t('settings.editor.fontSizeAria')}
              value={prefs.fontSize}
              onChange={(event) => setEditorPreferences({ fontSize: Number(event.target.value) })}
            >
              {EDITOR_FONT_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}px
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>{t('settings.editor.lineHeight')}</span>
            <select
              className="input input--select"
              aria-label={t('settings.editor.lineHeightAria')}
              value={prefs.lineHeight}
              onChange={(event) => setEditorPreferences({ lineHeight: Number(event.target.value) })}
            >
              {EDITOR_LINE_HEIGHTS.map((height) => (
                <option key={height} value={height}>
                  {height}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>{t('settings.editor.readingWidth')}</span>
            <select
              className="input input--select"
              aria-label={t('settings.editor.readingWidthAria')}
              value={prefs.readingWidth}
              onChange={(event) =>
                setEditorPreferences({ readingWidth: Number(event.target.value) })
              }
            >
              {READING_WIDTHS.map((width) => (
                <option key={width} value={width}>
                  {t(WIDTH_KEYS[width] as MessageKey)}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field settings-field--check">
            <input
              type="checkbox"
              checked={prefs.showLineNumbers}
              onChange={(event) => setEditorPreferences({ showLineNumbers: event.target.checked })}
            />
            <span>{t('settings.editor.showLineNumbers')}</span>
          </label>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.editor.previewTitle')}</h3>
          <p className="settings-card__desc">{t('settings.editor.previewDesc')}</p>
        </div>
        <div
          className="settings-editor-preview"
          data-testid="editor-preview"
          style={{ fontSize: `${prefs.fontSize}px`, lineHeight: prefs.lineHeight }}
        >
          <span className="settings-editor-preview__gutter" aria-hidden="true">
            {prefs.showLineNumbers ? '1\n2\n3' : ''}
          </span>
          <span>
            {t('settings.editor.previewLine1')}
            <br />
            {t('settings.editor.previewPrefix')}{' '}
            <span className="settings-preview__link">{t('settings.editor.previewLink')}</span>{' '}
            {t('settings.editor.previewSuffix')}
            <br />
            <span className="settings-preview__tag">{t('settings.editor.previewTag')}</span>
          </span>
        </div>
      </section>
    </div>
  );
}
