import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CleanService,
  ConceptNotesService,
  FileDropSubscribe,
  FilePicker,
  ImageService,
  PublishPipeline,
  StagingService,
  TranslateService,
  WorkspaceStore,
  WritingService,
} from '@services';
import { createNoteSyncService } from '@services';
import { WelcomeHeading } from './assistant/WelcomeHeading';
import { useVerdictRecords } from './assistant/useAssistantLibrary';
import { CommandPalette, type PaletteAction } from './editor/CommandPalette';
import { NoteList } from './notes/NoteList';
import { ReviewRail } from './rail/ReviewRail';
import { ArticleStage, type ViewMode } from './reading/ArticleStage';
import type { CollapsiblePanel } from './shell/useCollapsible';
import { Icon } from './shell/Icon';
import type { Theme } from './shell/useTheme';
import { BaselinePanel } from './staging/BaselinePanel';
import { NoteHeader } from './workspace/NoteHeader';
import { useWorkspaceModel } from './workspace/useWorkspaceModel';
import { useWorkspaceNavigation } from './workspace/useWorkspaceNavigation';
import { useWorkspaceShortcuts } from './workspace/useWorkspaceShortcuts';
import { ErrorBanner } from './shell/ErrorBanner';
import { errorDisplay } from './i18n/error-display';
import { useLocale, useT } from './i18n/locale-context';
import { initialView } from './workspace-meta';

/** 底部操作提示（toast）自动收起时长，毫秒。 */
const TOAST_MS = 2600;
interface PaletteControl {
  open: boolean;
  toggle(): void;
  close(): void;
}
export interface WorkspaceViewProps {
  store: WorkspaceStore;
  /** 组合根注入的导入闸门；未注入时不渲染待审核区（测试与纯阅读场景）。 */
  staging?: StagingService;
  /** 组合根注入的手写基线闸门；未注入时不渲染保真基线段。 */
  cleaning?: CleanService;
  /** 一次导入结束后通知应用壳刷新右上角任务浮层。 */
  onJobsChanged?: () => void;
  /** 组合根注入的原生拖放订阅；Tauri 窗口必须注入，浏览器预览留空。 */
  fileDrop?: FileDropSubscribe;
  /** 桌面端系统文件选择；浏览器预览不传。 */
  picker?: FilePicker;
  /** 图片地址解析；未注入时图片显示为缺失占位。 */
  resolveAsset?: (path: string) => Promise<string | null>;
  onOpenExternal?: (url: string) => void; // 外链用系统默认浏览器打开
  /** 粘贴/拖入图片写入附件；未注入时不接管粘贴。 */
  onAttachImage?: (file: File) => Promise<string | null>;
  /** 组合根注入的发布管线；未注入时不渲染发布/撤回入口（纯阅读场景）。 */
  publish?: PublishPipeline;
  /** 组合根注入的翻译服务；未注入时不渲染翻译入口。 */
  translate?: TranslateService;
  /** 组合根注入的 AI 写作服务；未注入时不渲染写作入口。 */
  writing?: WritingService;
  /** 组合根注入的图像生成服务；未注入时不渲染「生成配图」。 */
  image?: ImageService;
  /** 组合根注入的概念落盘服务；未注入时概念面板用内存态。 */
  concepts?: ConceptNotesService;
  /** 命令面板开关由应用壳（顶栏按钮与 ⌘K）持有，工作台只消费。 */
  palette: PaletteControl;
  /** 主题由应用壳唯一持有：顶栏按钮与命令面板共用同一份状态。 */
  theme: Theme;
  onToggleTheme: () => void;
  /** 左右两翼折叠状态由应用壳（顶栏按钮）持有，工作台只消费。 */
  sidebar: CollapsiblePanel;
  rail: CollapsiblePanel;
}
export function WorkspaceView({
  store,
  staging,
  cleaning,
  onJobsChanged,
  fileDrop,
  palette,
  resolveAsset,
  onOpenExternal,
  onAttachImage,
  publish,
  translate,
  writing,
  image,
  concepts,
  picker,
  sidebar,
  rail,
  theme,
  onToggleTheme,
}: WorkspaceViewProps) {
  const t = useT();
  const locale = useLocale();
  const [pendingDelete, setPendingDelete] = useState(false);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(initialView);
  const [showOutline, setShowOutline] = useState(true);
  const [notice, setNotice] = useState('');
  const splitScrollRef = useRef<HTMLDivElement | null>(null);
  const {
    snapshot,
    active,
    body,
    activeId,
    doc,
    knowledge,
    notes,
    stats,
    translation,
    outlineItems,
    publishStatus,
    refreshPublishStatus,
    activePublished,
    syncStates,
    activeSyncState,
    markSync,
    metaText,
  } = useWorkspaceModel({
    store,
    ...(translate ? { translate } : {}),
    ...(publish ? { publish } : {}),
    tagFilter,
    viewMode,
    onNotice: setNotice,
    onTranslationStarted: () => setViewMode('read'),
  });
  const paletteRef = useRef(palette);
  paletteRef.current = palette;
  const syncService = useMemo(
    () => (publish ? createNoteSyncService({ store, publish }) : undefined),
    [store, publish],
  );
  useWorkspaceShortcuts(store, palette);

  useEffect(() => {
    setPendingDelete(false);
  }, [active?.id]);

  useEffect(() => {
    store.setLocale?.(locale);
  }, [store, locale]);

  // 操作提示走底部 toast，不占用自动保存状态位；2.6 秒后自动收起，换新提示时重新计时。
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const onScrollRatio = useCallback((ratio: number) => {
    const element = splitScrollRef.current;
    if (!element) return;
    const range = element.scrollHeight - element.clientHeight;
    if (range > 0) element.scrollTop = ratio * range;
  }, []);

  // 站内跳转统一走返回栈：指向栈顶的那篇就原路退回，否则把当前笔记压栈。
  const {
    navigate,
    goBack,
    openFresh,
    createNote,
    openWiki,
    openNoteRef,
    backTitle,
    copyWikiLink,
  } = useWorkspaceNavigation({
    store,
    notes: snapshot.notes,
    knowledge,
    active,
    activeId,
    setNotice,
  });

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [
      {
        id: 'new',
        title: t('workspace.view.newNote'),
        hint: 'Mod-N',
        icon: 'file-plus',
        run: createNote,
      },
      {
        id: 'save',
        title: t('workspace.palette.saveCurrent'),
        hint: 'Mod-S',
        icon: 'check',
        run: () => void store.save(),
      },
      {
        id: 'theme',
        title: t('shell.titleBar.toggleTheme'),
        hint: t(
          theme === 'light' ? 'workspace.palette.themeToDark' : 'workspace.palette.themeToLight',
        ),
        icon: 'sun',
        run: onToggleTheme,
      },
      {
        id: 'view',
        title: t('workspace.palette.toggleSplit'),
        icon: 'columns',
        run: () => setViewMode((value) => (value === 'split' ? 'edit' : 'split')),
      },
      {
        id: 'outline',
        title: t('workspace.palette.toggleOutline'),
        icon: 'outline',
        run: () => setShowOutline((value) => !value),
      },
      {
        id: 'copy-link',
        title: t('workspace.palette.copyWikiLink'),
        icon: 'command',
        run: () => void copyWikiLink(),
      },
    ];
    for (const note of snapshot.notes.slice(0, 30)) {
      list.push({
        id: `open-${note.id}`,
        title: t('workspace.palette.openNote', {
          title: note.title || t('workspace.untitledNote'),
        }),
        icon: 'pencil',
        run: () => openFresh(note.id),
      });
    }
    return list;
  }, [copyWikiLink, createNote, onToggleTheme, openFresh, snapshot.notes, store, t, theme]);

  const verdictRecords = useVerdictRecords();

  return (
    <div
      className={`workspace${sidebar.collapsed ? ' workspace--list-hidden' : ''}${rail.collapsed ? ' workspace--rail-hidden' : ''}`}
      data-testid="workspace-view"
    >
      <NoteList
        notes={notes}
        activeId={active?.id ?? null}
        query={snapshot.query}
        issues={snapshot.issues}
        tags={knowledge.tags}
        tagFilter={tagFilter}
        status={snapshot.status}
        stats={stats}
        publishStatus={publish ? publishStatus : undefined}
        syncStates={publish ? syncStates : undefined}
        verdictRecords={verdictRecords}
        hidden={sidebar.collapsed}
        onOpen={openFresh}
        onCreate={createNote}
        onQuery={(query) => store.setQuery(query)}
        onTag={(tag) => setTagFilter(tag)}
      />

      <main className="editor" aria-label={t('workspace.view.editorAria')}>
        {snapshot.status === 'loading' && (
          <p className="empty-hint">{t('workspace.view.loading')}</p>
        )}
        {snapshot.error && (
          <ErrorBanner
            {...errorDisplay(snapshot.error, t, 'workspace.view.errorFallback', locale)}
            {...(snapshot.retryDeleteId
              ? {
                  actionLabel: t('workspace.view.retryDeleteCleanup'),
                  onAction: () => void store.remove(snapshot.retryDeleteId ?? ''),
                }
              : {})}
          />
        )}
        {active ? (
          <>
            <NoteHeader
              document={{
                store,
                active,
                dirty: snapshot.dirty,
                metaText,
                viewMode,
                onViewMode: setViewMode,
                showOutline,
                onToggleOutline: () => setShowOutline((value) => !value),
              }}
              tools={{
                ...(image ? { image } : {}),
                ...(translate ? { translate } : {}),
                translation: translation.state,
                onTranslateStart: translation.start,
                onTranslateCancel: translation.cancel,
                onTranslateDismiss: translation.dismiss,
                ...(writing ? { writing } : {}),
                ...(publish ? { publish } : {}),
                ...(publish
                  ? {
                      sync: syncService,
                      syncState: activeSyncState,
                      onSyncStateChange: markSync,
                    }
                  : {}),
              }}
              actions={{
                onDelete: () => setPendingDelete(true),
                onNotice: setNotice,
                onPublishChanged: refreshPublishStatus,
                ...(onOpenExternal ? { onOpenExternal } : {}),
                onOpenNoteRef: openNoteRef,
              }}
            />
            {cleaning &&
              active.source.kind === 'manual' &&
              active.cleaning.report &&
              (active.status === 'draft' || active.status === 'cleaned') && (
                <BaselinePanel
                  cleaning={cleaning}
                  noteId={active.id}
                  dirty={snapshot.dirty}
                  onPromoted={() => void store.reloadActive()}
                />
              )}
            {snapshot.conflict && (
              <div className="conflict-banner" role="alert">
                <span>{t('workspace.view.conflict.message')}</span>
                <button className="button" onClick={() => void store.reloadActive()}>
                  {t('workspace.view.conflict.discardLocal')}
                </button>
                <button className="button" onClick={() => void store.saveCopy()}>
                  {t('workspace.view.conflict.saveCopy')}
                </button>
                <button className="button" onClick={() => void store.overwrite()}>
                  {t('workspace.view.conflict.overwrite')}
                </button>
              </div>
            )}
            {pendingDelete && (
              <div className="conflict-banner" role="alert" data-testid="delete-confirm">
                <span>
                  {activePublished
                    ? t('workspace.view.deleteConfirm.published')
                    : t('workspace.view.deleteConfirm.unpublished')}
                </span>
                <button className="button" onClick={() => setPendingDelete(false)}>
                  {t('common.cancel')}
                </button>
                <button
                  className="button"
                  data-testid="delete-confirm-yes"
                  onClick={() => {
                    setPendingDelete(false);
                    void store.remove(active.id);
                  }}
                >
                  {activePublished
                    ? t('workspace.view.deleteConfirm.withdrawAndDelete')
                    : t('workspace.view.deleteConfirm.confirmDelete')}
                </button>
              </div>
            )}
            <ArticleStage
              viewMode={viewMode}
              body={body}
              doc={doc}
              translation={translation.state}
              outlineItems={outlineItems}
              showOutline={showOutline}
              splitScrollRef={splitScrollRef}
              resolveAsset={resolveAsset}
              onOpenWiki={openWiki}
              onOpenTag={(tag) => setTagFilter(tag)}
              onOpenExternal={onOpenExternal}
              notes={snapshot.notes.map((note) => ({ id: note.id, title: note.title }))}
              onBodyChange={(next) => store.updateBody(next)}
              onSave={() => void store.save()}
              onAttachImage={onAttachImage}
              onScrollRatio={onScrollRatio}
            />
          </>
        ) : (
          <div className="empty-state">
            <span className="empty-state__icon" aria-hidden="true">
              <Icon name="pencil" />
            </span>
            <WelcomeHeading />
            <p>{t('workspace.view.emptyHint')}</p>
            <button className="button button--accent" onClick={createNote}>
              {t('workspace.view.newNote')}
            </button>
          </div>
        )}
      </main>

      <ReviewRail
        panel={rail}
        activeNoteId={activeId}
        article={
          active
            ? {
                note: {
                  id: active.id,
                  title: active.title,
                  body,
                  tags: active.tags,
                  ...(active.summary !== undefined ? { summary: active.summary } : {}),
                },
                knowledge,
                backTitle,
                onOpenNote: (id) => void navigate(id),
                onOpenTag: (tag) => setTagFilter(tag),
                onBack: goBack,
                onSummaryChange: (summary) => store.setSummary(summary),
                onTagAdd: (tag) => store.addTag(tag),
                ...(concepts ? { concepts } : {}),
              }
            : null
        }
        staging={staging}
        onPromoted={() => {
          // 晋升（进入审核）会改写磁盘上的状态位，已保存的哈希随之过期：
          // 没有文件监听时（浏览器预览）下一次保存会被误判成外部修改，所以同步一次当前笔记。
          const current = store.getSnapshot();
          if (current.active && !current.dirty) void store.reloadActive();
          void store.load();
        }}
        onImported={() => onJobsChanged?.()}
        subscribe={fileDrop}
        picker={picker}
      />
      {palette.open && <CommandPalette actions={actions} onClose={palette.close} />}
      {notice ? (
        <div className="workspace-toast" role="status" data-testid="workspace-toast">
          {notice}
        </div>
      ) : null}
    </div>
  );
}
