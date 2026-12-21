import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { excerpt, noteStats } from '@kernel';
import type {
  CleanService,
  FileDropSubscribe,
  JobQueue,
  StagingService,
  WorkspaceStore,
} from '@services';
import { useAutosave } from './editor/useAutosave';
import { MarkdownView } from './markdown/MarkdownView';
import { TitleBar } from './shell/TitleBar';
import { BaselinePanel } from './staging/BaselinePanel';
import { JobLogPanel } from './staging/JobLogPanel';
import { StagingPanel } from './staging/StagingPanel';

const MarkdownEditor = lazy(() => import('./editor/MarkdownEditor'));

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

function noteExcerpt(body: string, query: string): string {
  const plain = body
    .replace(/^---[\s\S]*?---\n?/, '')
    .replace(/[#>*`|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return excerpt(plain, query);
}

export function App({ store, onDragStart, staging, cleaning, jobs, fileDrop }: AppProps) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [jobTick, setJobTick] = useState(0);
  const notes = store.search();
  const active = snapshot.active;
  const stats = noteStats(snapshot.notes.map((note) => (note.id === active?.id ? active : note)));
  const persisted = active ? snapshot.notes.find((note) => note.id === active.id) : undefined;
  const autosave = useAutosave({
    value: active?.body ?? '',
    savedValue: persisted?.body ?? null,
    save: () => store.save(),
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void store.save();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store]);

  return (
    <div className="app-shell">
      <TitleBar status="v0.4.0 · M2 导入与清洗" onDragStart={onDragStart} />
      <div className="app-body">
        <aside className="sidebar" aria-label="知识库">
          <div className="sidebar-head">
            <h1 className="sidebar-title">知识库</h1>
            <button className="button button--accent" onClick={() => void store.create()}>
              新建
            </button>
          </div>
          <input
            className="input"
            aria-label="搜索笔记"
            placeholder="搜索标题、正文或标签"
            value={snapshot.query}
            onChange={(event) => store.setQuery(event.target.value)}
          />
          <div className="stats" aria-label="知识库统计">
            <span data-testid="stat-notes">{stats.notes} 篇</span>
            <span data-testid="stat-tags">{stats.tags} 标签</span>
            <span data-testid="stat-verified">{stats.verified} 已验证</span>
            <span data-testid="stat-open">{stats.open} 待验证</span>
          </div>
          {snapshot.issues.length > 0 && (
            <div className="error-banner" role="alert" data-testid="note-issues">
              <p>以下笔记无法解析，已跳过（不静默修复）：</p>
              <ul>
                {snapshot.issues.map((issue) => (
                  <li key={issue.path}>
                    {issue.path}：{issue.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="note-list">
            {notes.map((note) => (
              <button
                key={note.id}
                data-testid="note-row"
                className={`note-item${note.id === active?.id ? ' note-item--active' : ''}`}
                onClick={() => void store.open(note.id)}
              >
                <span className="note-item__title">{note.title || '未命名笔记'}</span>
                <span className="note-item__meta">
                  {STATUS_LABEL[note.status] ?? note.status} ·{' '}
                  {VERDICT_LABEL[note.verdict] ?? note.verdict}
                  {note.tags.length > 0 ? ` · ${note.tags.join(' / ')}` : ''}
                </span>
                <span className="note-item__excerpt" data-testid="note-excerpt">
                  {noteExcerpt(note.body, snapshot.query)}
                </span>
              </button>
            ))}
            {snapshot.status === 'ready' && notes.length === 0 && (
              <p className="empty-hint">
                {snapshot.query ? '没有匹配的笔记。' : '还没有笔记，点「新建」开始。'}
              </p>
            )}
          </div>
        </aside>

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
                <button
                  className="button button--accent"
                  disabled={!snapshot.dirty}
                  onClick={() => void store.save()}
                >
                  保存
                </button>
              </div>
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
              <Suspense fallback={<p className="empty-hint">正在加载编辑器…</p>}>
                <MarkdownEditor
                  value={active.body}
                  onChange={(body) => store.updateBody(body)}
                  onSave={() => void store.save()}
                />
              </Suspense>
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

        <section className="preview" aria-label="阅读区">
          {staging && (
            <StagingPanel
              staging={staging}
              onPromoted={() => void store.load()}
              onImported={() => setJobTick((value) => value + 1)}
              subscribe={fileDrop}
            />
          )}
          {jobs && <JobLogPanel jobs={jobs} refreshToken={jobTick} />}
          <p className="column-title">阅读</p>
          {active ? (
            <>
              <h2 className="preview-title">{active.title || '未命名笔记'}</h2>
              <MarkdownView source={active.body} />
            </>
          ) : (
            <p className="empty-hint">打开一篇笔记后在这里阅读渲染结果。</p>
          )}
        </section>
      </div>
      <footer className="app-statusbar">
        <span>{snapshot.notes.length} 篇笔记</span>
        <span>{snapshot.dirty ? '有未保存修改' : '已同步到磁盘'}</span>
        <span>本地 Markdown</span>
      </footer>
    </div>
  );
}
