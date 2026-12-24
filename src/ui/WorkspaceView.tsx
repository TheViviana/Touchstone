import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  buildKnowledgeIndex,
  extractInlineTags,
  noteStats,
  parseArticleOutline,
  parseMarkdownDocument,
  resolveWikiNote,
} from '@kernel';
import type {
  CleanService,
  FileDropSubscribe,
  FilePicker,
  ImageService,
  PublishPipeline,
  PublishStatus,
  StagingService,
  TranslateService,
  WorkspaceStore,
  WritingService,
} from '@services';
import { WelcomeHeading } from './assistant/WelcomeHeading';
import { useEditorMemory } from './assistant/useEditorMemory';
import { SettingsShortcut } from './settings/SettingsShortcut';
import { CommandPalette, type PaletteAction } from './editor/CommandPalette';
import { NoteTools } from './editor/NoteTools';
import { autosaveSignature, useAutosave } from './editor/useAutosave';
import { NoteList } from './notes/NoteList';
import { PublishPanel } from './publish/PublishPanel';
import { ReviewRail } from './rail/ReviewRail';
import { ArticleStage, type ViewMode } from './reading/ArticleStage';
import { TranslateControls } from './reading/TranslateControls';
import { useTranslation } from './reading/useTranslation';
import type { CollapsiblePanel } from './shell/useCollapsible';
import { Icon } from './shell/Icon';
import type { Theme } from './shell/useTheme';
import { BaselinePanel } from './staging/BaselinePanel';
import { VerdictBar } from './verdict/VerdictBar';
import { WritingDock, WritingToggle } from './write/WritingDock';
import { STATUS_LABEL, VIEW_KEY, initialView } from './workspace-meta';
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
  picker,
  sidebar,
  rail,
  theme,
  onToggleTheme,
}: WorkspaceViewProps) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [publishTick, setPublishTick] = useState(0);
  const [publishStatus, setPublishStatus] = useState<Record<string, PublishStatus>>({});
  const [pendingDelete, setPendingDelete] = useState(false);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(initialView);
  const [writingOpen, setWritingOpen] = useState(false);
  const [showOutline, setShowOutline] = useState(true);
  const [notice, setNotice] = useState('');
  const [returnStack, setReturnStack] = useState<string[]>([]);
  const splitScrollRef = useRef<HTMLDivElement | null>(null);
  const active = snapshot.active;
  const body = active?.body ?? '';
  const activeId = active?.id ?? null;
  const stackRef = useRef<string[]>(returnStack);
  stackRef.current = returnStack;
  const activeIdRef = useRef<string | null>(activeId);
  activeIdRef.current = activeId;
  const deferredBody = useDeferredValue(body);
  useEditorMemory(activeId, active?.title ?? '', deferredBody, active?.tags ?? []);
  const doc = useMemo(
    () => (activeId ? parseMarkdownDocument(deferredBody) : null),
    [activeId, deferredBody],
  );
  const deferredNotes = useDeferredValue(snapshot.notes);
  const knowledge = useMemo(
    () =>
      buildKnowledgeIndex(
        deferredNotes.map(({ id, title, body: noteBody, tags }) => ({
          id,
          title,
          body: noteBody,
          tags,
        })),
      ),
    [deferredNotes],
  );
  const searched = store.search();
  const notes = tagFilter
    ? searched.filter(
        (note) => note.tags.includes(tagFilter) || extractInlineTags(note.body).includes(tagFilter),
      )
    : searched;
  const stats = noteStats(
    snapshot.notes.map((note) => (note.id === active?.id && active ? active : note)),
  );
  const persisted = active ? snapshot.notes.find((note) => note.id === active.id) : undefined;
  const autosave = useAutosave({
    value: active ? autosaveSignature(active) : '',
    savedValue: persisted ? autosaveSignature(persisted) : null,
    save: () => store.save(),
  });
  const translation = useTranslation({
    service: translate,
    text: body,
    noteId: activeId,
    onNotice: setNotice,
    onStarted: () => setViewMode('read'),
  });
  const outlineItems = useMemo(() => parseArticleOutline(body), [body]);
  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_KEY, viewMode);
    } catch {
      // 视图偏好不持久化也能继续使用。
    }
  }, [viewMode]);
  const paletteRef = useRef(palette);
  paletteRef.current = palette;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const modifier = event.metaKey || event.ctrlKey;
      if (modifier && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void store.save();
        return;
      }
      if (modifier && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        paletteRef.current.toggle();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store]);

  useEffect(() => {
    setPendingDelete(false);
  }, [active?.id]);

  // 发布状态以 publish-log 为准：列表标记与撤回入口都读同一份记录，不改笔记 frontmatter。
  useEffect(() => {
    if (!publish) return;
    let cancelled = false;
    void publish
      .records()
      .then((records) => {
        if (cancelled) return;
        setPublishStatus(
          Object.fromEntries(records.map((record) => [record.noteId, record.status])),
        );
      })
      .catch(() => {
        if (!cancelled) setPublishStatus({});
      });
    return () => {
      cancelled = true;
    };
  }, [publish, publishTick, snapshot.notes.length]);

  const onScrollRatio = useCallback((ratio: number) => {
    const element = splitScrollRef.current;
    if (!element) return;
    const range = element.scrollHeight - element.clientHeight;
    if (range > 0) element.scrollTop = ratio * range;
  }, []);

  // 站内跳转统一走返回栈：指向栈顶的那篇就原路退回，否则把当前笔记压栈。
  const navigate = useCallback(
    (id: string): Promise<void> => {
      const current = activeIdRef.current;
      if (!current || id === current) return Promise.resolve();
      const stack = stackRef.current;
      const next = stack[stack.length - 1] === id ? stack.slice(0, -1) : [...stack, current];
      setReturnStack(next);
      return store.open(id);
    },
    [store],
  );

  const goBack = useCallback(() => {
    const stack = stackRef.current;
    const previous = stack[stack.length - 1];
    if (!previous) return;
    setReturnStack(stack.slice(0, -1));
    void store.open(previous);
  }, [store]);

  const openFresh = useCallback(
    (id: string) => {
      setReturnStack([]);
      void store.open(id);
    },
    [store],
  );

  const createNote = useCallback(() => {
    setReturnStack([]);
    void store.create();
  }, [store]);

  useEffect(() => {
    if (!activeId) setReturnStack([]);
  }, [activeId]);

  const openWiki = useCallback(
    (target: string) => {
      const note = resolveWikiNote(knowledge, target);
      if (!note) {
        setNotice(`未找到笔记「${target}」`);
        return;
      }
      void navigate(note.id);
    },
    [knowledge, navigate],
  );

  const previousId = returnStack[returnStack.length - 1] ?? null;
  const previousNote = previousId
    ? snapshot.notes.find((note) => note.id === previousId)
    : undefined;
  const backTitle = previousId ? previousNote?.title || '未命名笔记' : null;

  const copyWikiLink = useCallback(async () => {
    if (!active) return;
    try {
      await navigator.clipboard?.writeText(`[[${active.title}]]`);
      setNotice('已复制双链');
    } catch {
      setNotice('复制失败');
    }
  }, [active]);

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [
      {
        id: 'new',
        title: '新建笔记',
        hint: 'Mod-N',
        icon: 'file-plus',
        run: createNote,
      },
      {
        id: 'save',
        title: '保存当前笔记',
        hint: 'Mod-S',
        icon: 'check',
        run: () => void store.save(),
      },
      {
        id: 'theme',
        title: '切换主题',
        hint: theme === 'light' ? '浅色 → 深色' : '深色 → 浅色',
        icon: 'sun',
        run: onToggleTheme,
      },
      {
        id: 'view',
        title: '切换分栏预览',
        icon: 'columns',
        run: () => setViewMode((value) => (value === 'split' ? 'edit' : 'split')),
      },
      {
        id: 'outline',
        title: '显示/隐藏大纲',
        icon: 'outline',
        run: () => setShowOutline((value) => !value),
      },
      {
        id: 'copy-link',
        title: '复制当前笔记双链',
        icon: 'command',
        run: () => void copyWikiLink(),
      },
    ];
    for (const note of snapshot.notes.slice(0, 30)) {
      list.push({
        id: `open-${note.id}`,
        title: `打开：${note.title || '未命名笔记'}`,
        icon: 'pencil',
        run: () => openFresh(note.id),
      });
    }
    return list;
  }, [copyWikiLink, createNote, onToggleTheme, openFresh, snapshot.notes, store, theme]);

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
        hidden={sidebar.collapsed}
        onOpen={openFresh}
        onCreate={createNote}
        onQuery={(query) => store.setQuery(query)}
        onTag={(tag) => setTagFilter(tag)}
      />

      <main className="editor" aria-label="编辑区">
        {snapshot.status === 'loading' && <p className="empty-hint">正在读取工作区…</p>}
        {snapshot.error && (
          <p className="error-banner" role="alert">
            {snapshot.error}
          </p>
        )}
        {active ? (
          <>
            <div className="editor-toolbar">
              <NoteTools store={store} image={image} onNotice={setNotice} />
              <input
                className="input input--title"
                aria-label="笔记标题"
                value={active.title}
                onChange={(event) => store.updateTitle(event.target.value)}
              />
              {active.status === 'draft' || active.status === 'cleaned' ? (
                <select
                  className="input input--select"
                  aria-label="笔记状态"
                  value={active.status}
                  onChange={(event) => store.setStatus(event.target.value as typeof active.status)}
                >
                  <option value="draft">草稿</option>
                  <option value="cleaned">已清洗</option>
                </select>
              ) : (
                <span className="status-locked" data-testid="status-locked">
                  {STATUS_LABEL[active.status] ?? active.status}
                </span>
              )}
              <div className="editor-toolbar__actions">
                <div className="seg" role="group" aria-label="视图模式">
                  {(['edit', 'split', 'read'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className="seg__btn"
                      aria-label={`${mode === 'edit' ? '编辑' : mode === 'split' ? '分栏' : '阅读'}模式`}
                      aria-pressed={viewMode === mode}
                      onClick={() => setViewMode(mode)}
                    >
                      {mode === 'edit' ? '编辑' : mode === 'split' ? '分栏' : '阅读'}
                    </button>
                  ))}
                </div>
                <SettingsShortcut page="editor" label="笔记设置" />
                <button
                  type="button"
                  className="button button--ghost button--icon"
                  aria-label="切换大纲"
                  aria-pressed={showOutline}
                  title="切换大纲"
                  onClick={() => setShowOutline((value) => !value)}
                >
                  <Icon name="outline" />
                </button>
                <TranslateControls
                  available={translate !== undefined}
                  state={translation.state}
                  onStart={translation.start}
                  onCancel={translation.cancel}
                  onDismiss={translation.dismiss}
                />
                {writing && (
                  <WritingToggle
                    open={writingOpen}
                    onToggle={() => setWritingOpen((value) => !value)}
                  />
                )}
                <span className="toolbar__sep" aria-hidden="true" />
                <button
                  className="button button--accent"
                  disabled={!snapshot.dirty}
                  onClick={() => void store.save()}
                >
                  保存
                </button>
                <button
                  type="button"
                  className="button button--ghost button--icon button--danger-hover"
                  aria-label="删除笔记"
                  title="删除笔记"
                  data-testid="delete-note"
                  onClick={() => setPendingDelete(true)}
                >
                  <Icon name="trash" />
                </button>
              </div>
            </div>
            {writing && writingOpen && (
              <WritingDock
                service={writing}
                store={store}
                noteId={active.id}
                body={body}
                onClose={() => setWritingOpen(false)}
                onNotice={setNotice}
              />
            )}
            <div className="editor-statusbar">
              {publish && (
                <PublishPanel
                  pipeline={publish}
                  note={active}
                  onChanged={() => setPublishTick((value) => value + 1)}
                />
              )}
              <VerdictBar
                noteId={active.id}
                verdict={active.verdict}
                onVerdict={(verdict) => store.setVerdict(verdict)}
              />
              <div className="verdict-row verdict-row--status">
                <span className="editor-meta">
                  {notice ||
                    (autosave.status === 'saving'
                      ? '自动保存中…'
                      : autosave.status === 'error'
                        ? '自动保存失败'
                        : snapshot.dirty
                          ? '未保存 · 将自动保存'
                          : snapshot.message || '已保存')}
                </span>
              </div>
            </div>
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
                <span>磁盘文件已被外部修改，当前编辑未覆盖。</span>
                <button className="button" onClick={() => void store.reloadActive()}>
                  放弃本地
                </button>
                <button className="button" onClick={() => void store.saveCopy()}>
                  另存副本
                </button>
                <button className="button" onClick={() => void store.overwrite()}>
                  强制覆盖
                </button>
              </div>
            )}
            {pendingDelete && (
              <div className="conflict-banner" role="alert" data-testid="delete-confirm">
                <span>删除后笔记移入回收站，界面不再显示；原件与导入记录保留。</span>
                <button className="button" onClick={() => setPendingDelete(false)}>
                  取消
                </button>
                <button
                  className="button"
                  data-testid="delete-confirm-yes"
                  onClick={() => {
                    setPendingDelete(false);
                    void store.remove(active.id);
                  }}
                >
                  确认删除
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
            <p>新建一篇 Markdown 笔记，或打开已有笔记。所有内容只保存在本地工作区。</p>
            <button className="button button--accent" onClick={createNote}>
              新建笔记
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
                },
                knowledge,
                backTitle,
                onOpenNote: (id) => void navigate(id),
                onOpenTag: (tag) => setTagFilter(tag),
                onBack: goBack,
              }
            : null
        }
        staging={staging}
        onPromoted={() => void store.load()}
        onImported={() => onJobsChanged?.()}
        subscribe={fileDrop}
        picker={picker}
      />
      {palette.open && <CommandPalette actions={actions} onClose={palette.close} />}
    </div>
  );
}
