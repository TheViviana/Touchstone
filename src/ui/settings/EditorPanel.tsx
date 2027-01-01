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
import { SettingsSegmented } from './SettingsSegmented';

const FONT_SIZE_KEYS: Readonly<Record<number, MessageKey>> = {
  12: 'settings.editor.fontSize.12',
  13: 'settings.editor.fontSize.13',
  14: 'settings.editor.fontSize.14',
  15: 'settings.editor.fontSize.15',
  16: 'settings.editor.fontSize.16',
};

const LINE_HEIGHT_KEYS: Readonly<Record<number, MessageKey>> = {
  1.5: 'settings.editor.lineHeight.15',
  1.65: 'settings.editor.lineHeight.165',
  1.8: 'settings.editor.lineHeight.18',
};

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

/** 笔记与编辑设置：视图与排版表单直接展示，预览卡片常驻下方。 */
export function EditorPanel() {
  const t = useT();
  const prefs = useEditorPreferences();

  return (
    <div className="settings-panel" data-testid="settings-panel-editor">
      <section className="settings-card" data-search-anchor="card-editor-view">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.editor.defaultViewTitle')}</h3>
          <p className="settings-card__desc">{t('settings.editor.defaultViewDesc')}</p>
        </div>
        <SettingsSegmented
          ariaLabel={t('settings.editor.defaultViewGroup')}
          value={prefs.defaultView}
          onChange={changeDefaultView}
          options={VIEWS.map((item) => ({
            id: item.id,
            label: t(item.labelKey),
            title: t(item.hintKey),
          }))}
        />
        <p className="settings-hint" data-testid="editor-view-hint">
          {t(VIEWS.find((item) => item.id === prefs.defaultView)?.hintKey ?? VIEWS[0]!.hintKey)}
        </p>
      </section>

      <section className="settings-card" data-search-anchor="card-editor-typography">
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
                  {t(FONT_SIZE_KEYS[size] as MessageKey)}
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
                  {t(LINE_HEIGHT_KEYS[height] as MessageKey)}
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
          <label className="settings-switch settings-field--wide">
            <input
              type="checkbox"
              aria-label={t('settings.editor.showLineNumbers')}
              checked={prefs.showLineNumbers}
              onChange={(event) => setEditorPreferences({ showLineNumbers: event.target.checked })}
            />
            <span>
              <span className="settings-switch__title">{t('settings.editor.showLineNumbers')}</span>
              <span className="settings-switch__desc">
                {t('settings.editor.showLineNumbersDesc')}
              </span>
            </span>
          </label>
        </div>
      </section>
      <section className="settings-card" data-search-anchor="card-editor-preview">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.editor.previewTitle')}</h3>
          <p className="settings-card__desc" data-testid="editor-preview-summary">
            {t('settings.editor.previewDesc', {
              size: prefs.fontSize,
              height: prefs.lineHeight,
              width: prefs.readingWidth,
              lines: prefs.showLineNumbers
                ? t('settings.editor.lineNumbersOn')
                : t('settings.editor.lineNumbersOff'),
            })}
          </p>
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
