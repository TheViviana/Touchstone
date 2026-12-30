import type { Note } from '@kernel';
import type {
  ImageService,
  PublishPipeline,
  TranslateService,
  VerdictSuggestionArgs,
  WorkspaceStore,
  WritingService,
} from '@services';
import { NoteTools } from '../editor/NoteTools';
import { PublishPanel } from '../publish/PublishPanel';
import { TranslateControls } from '../reading/TranslateControls';
import type { ViewMode } from '../reading/ArticleStage';
import type { TranslationState } from '../reading/useTranslation';
import { Icon } from '../shell/Icon';
import { SentencePanel } from '../verdict/SentencePanel';
import { VerdictBar } from '../verdict/VerdictBar';
import { WritingTool } from '../write/WritingDock';
import { STATUS_LABEL } from '../workspace-meta';

export interface NoteHeaderDocument {
  store: WorkspaceStore;
  active: Note;
  dirty: boolean;
  /** 右下角状态文案：暂态提示优先，其次自动保存状态与保存结果。 */
  metaText: string;
  viewMode: ViewMode;
  onViewMode(mode: ViewMode): void;
  showOutline: boolean;
  onToggleOutline(): void;
}

export interface NoteHeaderTools {
  image?: ImageService;
  translate?: TranslateService;
  translation: TranslationState | null;
  onTranslateStart(): void;
  onTranslateCancel(): void;
  onTranslateDismiss(): void;
  writing?: WritingService;
  publish?: PublishPipeline;
}

export interface NoteHeaderActions {
  onDelete(): void;
  onNotice(message: string): void;
  onPublishChanged(): void;
  onOpenExternal?: (url: string) => void;
  /** 结论证据回跳：按 id 或标题解析并打开另一篇笔记，未找到返回 false。 */
  onOpenNoteRef?: (ref: string) => boolean;
}

/** 按职责分组的笔记头条契约：文档操作、工具服务与通知/回调，避免二十余项 prop 平铺透传。 */
export interface NoteHeaderProps {
  document: NoteHeaderDocument;
  tools: NoteHeaderTools;
  actions: NoteHeaderActions;
}

const VIEW_MODES: ReadonlyArray<readonly [ViewMode, string, string]> = [
  ['edit', '编辑', '编辑模式'],
  ['split', '分栏', '分栏模式'],
  ['read', '阅读', '阅读模式'],
];

/**
 * 笔记头条两行布局（控件统一 28px 高）：
 * - 主行：标题、状态胶囊、【编辑|分栏|阅读】、结论检验三态+⚠、结论记录、保存；
 * - 次行：RAG 状态 pill + 发布/撤回 ┃ 自动保存状态 ┃ 句级标注 ┃ 大纲 ┃ 翻译、写作 ┃ ⋯ 更多、删除。
 * 低频操作（笔记设置、生成配图、语音转写、朗读）收进「⋯」菜单，见 `NoteTools`。
 */
export function NoteHeader({ document, tools, actions }: NoteHeaderProps) {
  const { store, active, dirty, metaText, viewMode, onViewMode, showOutline, onToggleOutline } =
    document;
  const {
    image,
    translate,
    translation,
    onTranslateStart,
    onTranslateCancel,
    onTranslateDismiss,
    writing,
    publish,
  } = tools;
  const { onDelete, onNotice, onPublishChanged, onOpenExternal, onOpenNoteRef } = actions;
  const statusEditable = active.status === 'draft' || active.status === 'cleaned';
  return (
    <header className="note-header" data-testid="note-header">
      <div className="note-header__row note-header__row--main">
        <input
          className="input input--title"
          aria-label="笔记标题"
          value={active.title}
          onChange={(event) => store.updateTitle(event.target.value)}
        />
        {statusEditable ? (
          <span className="status-pill status-pill--editable">
            <select
              className="status-pill__select"
              aria-label="笔记状态"
              value={active.status}
              onChange={(event) => store.setStatus(event.target.value as typeof active.status)}
            >
              <option value="draft">草稿</option>
              <option value="cleaned">已清洗</option>
            </select>
          </span>
        ) : (
          <span className="status-pill" data-testid="status-locked">
            {STATUS_LABEL[active.status] ?? active.status}
          </span>
        )}
        <div className="seg" role="group" aria-label="视图模式">
          {VIEW_MODES.map(([mode, text, label]) => (
            <button
              key={mode}
              type="button"
              className="seg__btn"
              aria-label={label}
              aria-pressed={viewMode === mode}
              onClick={() => onViewMode(mode)}
            >
              {text}
            </button>
          ))}
        </div>
        <VerdictBar
          noteId={active.id}
          title={active.title}
          verdict={active.verdict}
          body={active.body}
          onVerdict={(verdict) => store.setVerdict(verdict)}
          {...(onOpenNoteRef ? { onOpenNoteRef } : {})}
          {...(onOpenExternal ? { onOpenExternal } : {})}
          {...(writing
            ? { onSuggest: (args: VerdictSuggestionArgs) => writing.suggestVerdict(args) }
            : {})}
        />
        <button
          className="button button--accent"
          disabled={!dirty}
          onClick={() => void store.save()}
        >
          保存
        </button>
      </div>
      <div className="note-header__row note-header__row--sub">
        {publish && (
          <PublishPanel
            pipeline={publish}
            note={active}
            onChanged={onPublishChanged}
            onOpenExternal={onOpenExternal}
          />
        )}
        {publish && <span className="toolbar__sep" aria-hidden="true" />}
        <div className="note-header__tail">
          <span className="editor-meta">{metaText}</span>
          <div className="note-header__actions">
            <SentencePanel noteId={active.id} body={active.body} verdict={active.verdict} />
            <button
              type="button"
              className="button button--ghost button--icon"
              aria-label="切换大纲"
              aria-pressed={showOutline}
              title="切换大纲"
              onClick={onToggleOutline}
            >
              <Icon name="outline" />
            </button>
            {translate !== undefined || writing !== undefined ? (
              <span className="toolbar__sep" aria-hidden="true" />
            ) : null}
            <TranslateControls
              available={translate !== undefined}
              state={translation}
              onStart={onTranslateStart}
              onCancel={onTranslateCancel}
              onDismiss={onTranslateDismiss}
            />
            {writing && (
              <WritingTool
                service={writing}
                store={store}
                noteId={active.id}
                body={active.body}
                onNotice={onNotice}
              />
            )}
            <span className="toolbar__sep" aria-hidden="true" />
            <NoteTools store={store} image={image} onNotice={onNotice} />
            <button
              type="button"
              className="button button--ghost button--icon button--danger-hover"
              aria-label="删除笔记"
              title="删除笔记"
              data-testid="delete-note"
              onClick={onDelete}
            >
              <Icon name="trash" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
