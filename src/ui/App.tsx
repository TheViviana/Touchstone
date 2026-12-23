import type { EditorView } from '@codemirror/view';
import {
  lazy,
  Suspense,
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
  parseMarkdownDocument,
  resolveWikiNote,
} from '@kernel';
import type {
  AskService,
  CleanService,
  FileDropSubscribe,
  JobQueue,
  PublishPipeline,
  PublishStatus,
  StagingService,
  WorkspaceStore,
} from '@services';
import { AskPanel } from './ask/AskPanel';
import { CommandPalette, type PaletteAction } from './editor/CommandPalette';
import { useAutosave } from './editor/useAutosave';
import { MarkdownView } from './markdown/MarkdownView';
import { NoteList } from './notes/NoteList';
import { PublishPanel } from './publish/PublishPanel';
import { ReadingPane } from './reading/ReadingPane';
import { TitleBar } from './shell/TitleBar';
import { useTheme } from './shell/useTheme';
import { BaselinePanel } from './staging/BaselinePanel';
import { JobLogPanel } from './staging/JobLogPanel';
import { StagingPanel } from './staging/StagingPanel';

const MarkdownEditor = lazy(() => import('./editor/MarkdownEditor'));

type ViewMode = 'edit' | 'split' | 'read';
const VIEW_KEY = 'touchstone.view';

function initialView(): ViewMode {
  try {
    const stored = window.localStorage.getItem(VIEW_KEY);
    if (stored === 'edit' || stored === 'split' || stored === 'read') return stored;
  } catch {
    // 隐私模式读不到设置时用默认视图。
  }
  return 'edit';
}

interface AppProps {
  store: WorkspaceStore;
  onDragStart?: () => Promise<void>;
  /** 组合根注入的导入闸门；未注入时不渲染待审核区（测试与纯阅读场景）。 */
  staging?: StagingService;
  /** 组合根注入的手写基线闸门；未注入时不渲染保真基线段。 */
  cleaning?: CleanService;
  /** 组合根注入的任务队列；未注入时不渲染任务日志。 */
  jobs?: JobQueue;
  /** 组合根注入的原生拖放订阅；Tauri 窗口必须注入，浏览器预览留空。 */
  fileDrop?: FileDropSubscribe;
  /** 图片地址解析；未注入时图片显示为缺失占位。 */
  resolveAsset?: (path: string) => Promise<string | null>;
  /** 粘贴/拖入图片写入附件；未注入时不接管粘贴。 */
  onAttachImage?: (file: File) => Promise<string | null>;
  /** 组合根注入的问答服务；未注入时不渲染问答区（单元测试与纯阅读场景）。 */
  ask?: AskService;
  /** 组合根注入的发布管线；未注入时不渲染发布/撤回入口（纯阅读场景）。 */
  publish?: PublishPipeline;
}

const STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  cleaned: '已清洗',
  reviewed: '已审核',
  published: '已发布',
  withdrawn: '已撤回',
};

const VERDICT_LABEL: Record<string, string> = {
  supported: '支持',
  refuted: '证伪',
  open: '待验证',
};

export function App({
  store,
  onDragStart,
  staging,
  cleaning,
  jobs,
  fileDrop,
  resolveAsset,
  onAttachImage,
  ask,
  publish,
}: AppProps) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [jobTick, setJobTick] = useState(0);
  const [publishTick, setPublishTick] = useState(0);
  const [publishStatus, setPublishStatus] = useState<Record<string, PublishStatus>>({});
  const [pendingDelete, setPendingDelete] = useState(false);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(initialView);
  const [showOutline, setShowOutline] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [focusHeading, setFocusHeading] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const editorRef = useRef<EditorView | null>(null);
  const railPreviewRef = useRef<HTMLElement | null>(null);
  const splitPreviewRef = useRef<HTMLDivElement | null>(null);
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const [theme, toggleTheme] = useTheme();

  const active = snapshot.active;
  const body = active?.body ?? '';
  const activeId = active?.id ?? null;
  const deferredBody = useDeferredValue(body);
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
  const backlinks = active ? (knowledge.backlinks.get(active.id) ?? []) : [];

  const notes = useMemo(() => {
    const searched = store.search();
    if (!tagFilter) return searched;
    return searched.filter(
      (note) => note.tags.includes(tagFilter) || extractInlineTags(note.body).includes(tagFilter),
    );
  }, [store, snapshot.query, snapshot.notes, tagFilter]);

  const stats = noteStats(
    snapshot.notes.map((note) => (note.id === active?.id && active ? active : note)),
  );
  const persisted = active ? snapshot.notes.find((note) => note.id === active.id) : undefined;
  const autosave = useAutosave({
    value: body,
    savedValue: persisted?.body ?? null,
    save: () => store.save(),
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_KEY, viewMode);
    } catch {
      // 视图偏好不持久化也能继续使用。
    }
  }, [viewMode]);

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
        setPaletteOpen((value) => !value);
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

  const onViewReady = useCallback((view: EditorView | null) => {
    editorRef.current = view;
  }, []);

  const onScrollRatio = useCallback((ratio: number) => {
    const element =
      viewModeRef.current === 'split' ? splitPreviewRef.current : railPreviewRef.current;
    if (!element) return;
    const range = element.scrollHeight - element.clientHeight;
    if (range > 0) element.scrollTop = ratio * range;
  }, []);

  const onPreviewReady = useCallback((element: HTMLElement | null) => {
    railPreviewRef.current = element;
  }, []);

  const openWiki = useCallback(
    (target: string, heading: string | null) => {
      const note = resolveWikiNote(knowledge, target);
      if (!note) {
        setNotice(`未找到笔记「${target}」`);
        return;
      }
      void store.open(note.id).then(() => setFocusHeading(heading));
    },
    [knowledge, store],
  );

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
      { id: 'new', title: '新建笔记', hint: 'Mod-N', run: () => void store.create() },
      { id: 'save', title: '保存当前笔记', hint: 'Mod-S', run: () => void store.save() },
      { id: 'theme', title: '切换主题', run: toggleTheme },
      {
        id: 'view',
        title: '切换分栏预览',
        run: () => setViewMode((value) => (value === 'split' ? 'edit' : 'split')),
      },
      {
        id: 'outline',
        title: '显示/隐藏大纲',
        run: () => setShowOutline((value) => !value),
      },
      { id: 'copy-link', title: '复制当前笔记双链', run: () => void copyWikiLink() },
    ];
    for (const note of snapshot.notes.slice(0, 30)) {
      list.push({
        id: `open-${note.id}`,
        title: `打开：${note.title || '未命名笔记'}`,
        run: () => void store.open(note.id),
      });
    }
    return list;
  }, [copyWikiLink, snapshot.notes, store, toggleTheme]);

  return (
    <div className="app-shell">
      <TitleBar
        status="v0.4.0 · M1.5 Markdown 内核"
        onDragStart={onDragStart}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
      <div className="app-body">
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
          onOpen={(id) => void store.open(id)}
          onCreate={() => void store.create()}
          onQuery={(query) => store.setQuery(query)}
          onTag={(tag) => setTagFilter(tag)}
        />

        <main className="editor" aria-label="编辑区">
          {snapshot.status === 'loading' && <p className="empty-hint">正在读取工作区…</p>}
          {snapshot.status === 'error' && (
            <p className="error-banner" role="alert">
              {snapshot.error}
            </p>
          )}
          {active ? (
            <>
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
              <div className="editor-toolbar">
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
                    onChange={(event) =>
                      store.setStatus(event.target.value as typeof active.status)
                    }
                  >
                    <option value="draft">草稿</option>
                    <option value="cleaned">已清洗</option>
                  </select>
                ) : (
                  <span className="status-locked" data-testid="status-locked">
                    {STATUS_LABEL[active.status] ?? active.status}
                  </span>
                )}
                <div className="view-switch" role="group" aria-label="视图模式">
                  {(['edit', 'split', 'read'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`button button--chip${viewMode === mode ? ' button--chip-active' : ''}`}
                      aria-label={`${mode === 'edit' ? '编辑' : mode === 'split' ? '分栏' : '阅读'}模式`}
                      aria-pressed={viewMode === mode}
                      onClick={() => setViewMode(mode)}
                    >
                      {mode === 'edit' ? '编辑' : mode === 'split' ? '分栏' : '阅读'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="button button--chip"
                  aria-label="命令面板"
                  onClick={() => setPaletteOpen(true)}
                >
                  命令
                </button>
                <button
                  type="button"
                  className="button button--chip"
                  aria-label="切换大纲"
                  aria-pressed={showOutline}
                  onClick={() => setShowOutline((value) => !value)}
                >
                  大纲
                </button>
                <button
                  className="button button--accent"
                  disabled={!snapshot.dirty}
                  onClick={() => void store.save()}
                >
                  保存
                </button>
                <button
                  className="button"
                  data-testid="delete-note"
                  onClick={() => setPendingDelete(true)}
                >
                  删除
                </button>
              </div>
              {publish && (
                <PublishPanel
                  pipeline={publish}
                  note={active}
                  onChanged={() => setPublishTick((value) => value + 1)}
                />
              )}
              <div className="verdict-row" aria-label="结论检验">
                {(['supported', 'refuted', 'open'] as const).map((verdict) => (
                  <button
                    key={verdict}
                    className={`button button--chip${active.verdict === verdict ? ' button--chip-active' : ''}`}
                    onClick={() => store.setVerdict(verdict)}
                  >
                    {VERDICT_LABEL[verdict]}
                  </button>
                ))}
                <span className="editor-meta">
                  {autosave.status === 'saving'
                    ? '自动保存中…'
                    : autosave.status === 'error'
                      ? '自动保存失败'
                      : snapshot.dirty
                        ? '未保存 · 将自动保存'
                        : snapshot.message || '已保存'}
                </span>
              </div>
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
              {viewMode === 'read' && doc ? (
                <div className="read-main" aria-label="阅读视图">
                  <MarkdownView
                    document={doc}
                    resolveAsset={resolveAsset}
                    onOpenWiki={openWiki}
                    onOpenTag={(tag) => setTagFilter(tag)}
                  />
                </div>
              ) : (
                <div className={`work-area${viewMode === 'split' ? ' work-area--split' : ''}`}>
                  <div className="editor-pane">
                    <Suspense fallback={<p className="empty-hint">正在加载编辑器…</p>}>
                      <MarkdownEditor
                        value={body}
                        onChange={(next) => store.updateBody(next)}
                        onSave={() => void store.save()}
                        notes={snapshot.notes.map((note) => ({ id: note.id, title: note.title }))}
                        onAttachImage={onAttachImage}
                        onViewReady={onViewReady}
                        onScrollRatio={onScrollRatio}
                      />
                    </Suspense>
                  </div>
                  {viewMode === 'split' && doc && (
                    <div className="split-preview" aria-label="分栏预览" ref={splitPreviewRef}>
                      <MarkdownView
                        document={doc}
                        resolveAsset={resolveAsset}
                        onOpenWiki={openWiki}
                        onOpenTag={(tag) => setTagFilter(tag)}
                      />
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="empty-state">
              <h2>从左侧开始</h2>
              <p>新建一篇 Markdown 笔记，或打开已有笔记。所有内容只保存在本地工作区。</p>
              <button className="button button--accent" onClick={() => void store.create()}>
                新建笔记
              </button>
            </div>
          )}
        </main>

        <aside className="rail" aria-label="阅读与审核">
          {staging && (
            <div className="rail__panel">
              <StagingPanel
                staging={staging}
                onPromoted={() => void store.load()}
                onImported={() => setJobTick((value) => value + 1)}
                subscribe={fileDrop}
              />
            </div>
          )}
          {jobs && (
            <div className="rail__panel">
              <JobLogPanel jobs={jobs} refreshToken={jobTick} />
            </div>
          )}
          {ask && (
            <div className="rail__panel">
              <AskPanel
                ask={(question, onDelta) => ask.stream(question, onDelta ? { onDelta } : undefined)}
                onOpenNote={(id) => {
                  void store.open(id).then(() => setNotice('已打开引用笔记'));
                }}
                onFeedback={(input) => ask.feedback(input)}
              />
            </div>
          )}
          <ReadingPane
            title={active?.title ?? ''}
            doc={doc}
            backlinks={backlinks}
            resolveAsset={resolveAsset}
            onOpenWiki={openWiki}
            onOpenTag={(tag) => setTagFilter(tag)}
            onOpenNote={(id) => void store.open(id)}
            onReady={onPreviewReady}
            focusHeading={focusHeading}
            showOutline={showOutline}
          />
        </aside>
      </div>
      <footer className="app-statusbar">
        <span>{snapshot.notes.length} 篇笔记</span>
        <span>{snapshot.dirty ? '有未保存修改' : '已同步到磁盘'}</span>
        <span>{notice || '本地 Markdown'}</span>
      </footer>
      {paletteOpen && <CommandPalette actions={actions} onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}

export default App;
