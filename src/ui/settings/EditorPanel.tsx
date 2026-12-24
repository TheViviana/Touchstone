import {
  EDITOR_FONT_SIZES,
  EDITOR_LINE_HEIGHTS,
  READING_WIDTHS,
  setEditorPreferences,
  useEditorPreferences,
  type ViewPreference,
} from './preferences';

const VIEWS: readonly { id: ViewPreference; label: string; hint: string }[] = [
  { id: 'edit', label: '编辑', hint: '只显示 Markdown 源文' },
  { id: 'split', label: '分栏', hint: '左侧编辑，右侧实时预览' },
  { id: 'read', label: '阅读', hint: '只显示排版后的正文' },
];

const WIDTH_LABEL: Record<number, string> = {
  680: '窄（680px）',
  780: '标准（780px）',
  900: '宽（900px）',
};

function changeDefaultView(view: ViewPreference): void {
  setEditorPreferences({ defaultView: view });
  try {
    // 清掉上次视图缓存，下一次打开笔记时使用新的默认视图。
    window.localStorage.removeItem('touchstone.view');
  } catch {
    // 无法清理本地存储时仍保存默认视图偏好。
  }
}

/** 笔记与编辑设置：默认视图、字号、行高、行号与阅读栏宽；即时预览并落本地偏好。 */
export function EditorPanel() {
  const prefs = useEditorPreferences();

  return (
    <div className="settings-panel" data-testid="settings-panel-editor">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">默认视图</h3>
          <p className="settings-card__desc">打开笔记时优先使用的视图；上次手动切换仍会被记住。</p>
        </div>
        <div className="settings-choice-row" role="radiogroup" aria-label="默认视图">
          {VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={prefs.defaultView === item.id}
              aria-label={item.label}
              title={item.hint}
              className="settings-choice"
              onClick={() => changeDefaultView(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">排版</h3>
          <p className="settings-card__desc">字号、行高、行号与阅读栏宽即时生效。</p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field">
            <span>字号</span>
            <select
              className="input input--select"
              aria-label="编辑字号"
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
            <span>行高</span>
            <select
              className="input input--select"
              aria-label="编辑行高"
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
            <span>阅读栏宽</span>
            <select
              className="input input--select"
              aria-label="阅读栏宽"
              value={prefs.readingWidth}
              onChange={(event) =>
                setEditorPreferences({ readingWidth: Number(event.target.value) })
              }
            >
              {READING_WIDTHS.map((width) => (
                <option key={width} value={width}>
                  {WIDTH_LABEL[width]}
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
            <span>显示编辑区行号</span>
          </label>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">即时预览</h3>
          <p className="settings-card__desc">仅示意字号、行高与行号，不读取笔记正文。</p>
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
            # 阅读是一条缓慢的河
            <br />在 <span className="settings-preview__link">双链笔记</span> 里保留思考的痕迹。
            <br />
            <span className="settings-preview__tag">#标签</span>
          </span>
        </div>
      </section>
    </div>
  );
}
