import type { MessageKey, Note, SyncState } from '@kernel';
import type {
  ImageService,
  NoteSyncService,
  PublishPipeline,
  TranslateService,
  VerdictSuggestionArgs,
  WorkspaceStore,
  WritingService,
} from '@services';
import { NoteTools } from '../editor/NoteTools';
import { useLocale, useT } from '../i18n/locale-context';
import { PublishPanel } from '../publish/PublishPanel';
import { TranslateControls } from '../reading/TranslateControls';
import type { ViewMode } from '../reading/ArticleStage';
import type { TranslationState } from '../reading/useTranslation';
import { Icon } from '../shell/Icon';
import { SentencePanel } from '../verdict/SentencePanel';
import { VerdictBar } from '../verdict/VerdictBar';
import { WritingTool } from '../write/WritingDock';
import { statusLabel, syncLabel } from '../workspace-meta';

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
  sync?: NoteSyncService;
  syncState?: SyncState | null;
  onSyncStateChange?(noteId: string, phase: 'syncing' | 'failed' | null): void;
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

const VIEW_MODES: ReadonlyArray<readonly [ViewMode, MessageKey, MessageKey]> = [
  ['edit', 'workspace.noteHeader.viewMode.edit', 'workspace.noteHeader.viewMode.editAria'],
  ['split', 'workspace.noteHeader.viewMode.split', 'workspace.noteHeader.viewMode.splitAria'],
  ['read', 'workspace.noteHeader.viewMode.read', 'workspace.noteHeader.viewMode.readAria'],
];

/**
 * 笔记头条两行布局（控件统一 28px 高）：
 * - 主行：标题、状态胶囊、【编辑|分栏|阅读】、结论检验三态+⚠、结论记录、保存；
 * - 次行：RAG 状态 pill + 发布/撤回 ┃ 自动保存状态 ┃ 句级标注 ┃ 大纲 ┃ 翻译、写作 ┃ ⋯ 更多、删除。
 * 低频操作（笔记设置、生成配图、语音转写、朗读）收进「⋯」菜单，见 `NoteTools`。
 */
export function NoteHeader({ document, tools, actions }: NoteHeaderProps) {
  const t = useT();
  const locale = useLocale();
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
    sync,
    syncState,
    onSyncStateChange,
  } = tools;
  const { onDelete, onNotice, onPublishChanged, onOpenExternal, onOpenNoteRef } = actions;
  const statusEditable = active.status === 'draft' || active.status === 'cleaned';
  const syncTitle = syncState ? syncLabel(syncState, locale) : '';
  const syncText =
    syncState === 'pending-review' ? t('workspace.sync.compact.pendingReview') : syncTitle;
  return (
    <header className="note-header" data-testid="note-header">
      <div className="note-header__row note-header__row--main">
        <input
          className="input input--title"
          aria-label={t('workspace.noteHeader.titleAria')}
          value={active.title}
          onChange={(event) => store.updateTitle(event.target.value)}
        />
        {statusEditable ? (
          <span className="status-pill status-pill--editable">
            <select
              className="status-pill__select"
              aria-label={t('workspace.noteHeader.statusAria')}
              value={active.status}
              onChange={(event) => store.setStatus(event.target.value as typeof active.status)}
            >
              <option value="draft">{statusLabel('draft', locale)}</option>
              <option value="cleaned">{statusLabel('cleaned', locale)}</option>
            </select>
          </span>
        ) : (
          <span className="status-pill" data-testid="status-locked">
            {statusLabel(active.status, locale)}
          </span>
        )}
        {syncState && (
          <span
            className={`sync-pill sync-pill--${syncState}`}
            data-testid="sync-status"
            data-sync-state={syncState}
            aria-label={t('workspace.sync.aria')}
            title={syncTitle}
          >
            {syncText}
          </span>
        )}
        <div className="seg" role="group" aria-label={t('workspace.noteHeader.viewModeGroupAria')}>
          {VIEW_MODES.map(([mode, textKey, labelKey]) => (
            <button
              key={mode}
              type="button"
              className="seg__btn"
              aria-label={t(labelKey)}
              aria-pressed={viewMode === mode}
              onClick={() => onViewMode(mode)}
            >
              {t(textKey)}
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
            ? {
                onSuggest: (args: VerdictSuggestionArgs) => writing.suggestVerdict(args, locale),
              }
            : {})}
        />
        <button
          className="button button--accent"
          disabled={!dirty}
          onClick={() => void store.save()}
        >
          {t('common.save')}
        </button>
      </div>
      <div className="note-header__row note-header__row--sub">
        {publish && (
          <PublishPanel
            pipeline={publish}
            note={active}
            {...(sync ? { sync } : {})}
            onSyncStateChange={(phase) => onSyncStateChange?.(active.id, phase)}
            onChanged={onPublishChanged}
            onOpenExternal={onOpenExternal}
          />
        )}
        {syncState === 'stale' && (
          <span className="sync-hint" data-testid="sync-hint">
            {t('workspace.sync.staleHint')}
          </span>
        )}
        {publish && <span className="toolbar__sep" aria-hidden="true" />}
        <div className="note-header__tail">
          <span className="editor-meta">{metaText}</span>
          <div className="note-header__actions">
            <SentencePanel noteId={active.id} body={active.body} verdict={active.verdict} />
            <button
              type="button"
              className="button button--ghost button--icon"
              aria-label={t('workspace.noteHeader.toggleOutline')}
              aria-pressed={showOutline}
              title={t('workspace.noteHeader.toggleOutline')}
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
              aria-label={t('workspace.noteHeader.deleteNote')}
              title={t('workspace.noteHeader.deleteNote')}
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
