import type { Locale, MessageKey, Note, NoteStatus, Verdict } from '@kernel';
import { searchNotes, toTouchstoneError, translate } from '@kernel';
import type {
  Clock,
  FileWatcher,
  IdGenerator,
  NoteIssue,
  NoteRepository,
  PublishRecord,
} from '@ports';
import type { ManualBaseline } from './clean-service';
import type { NoteLifecycle } from './note-lifecycle';
import { deleteNote } from './note-delete';

export interface WorkspaceSnapshot {
  status: 'loading' | 'ready' | 'error';
  notes: Note[];
  active: Note | null;
  query: string;
  dirty: boolean;
  conflict: boolean;
  message: string;
  error: string | null;
  /** 删除清理失败后可重试删除的笔记 id；仅非空时由界面展示重试入口。 */
  retryDeleteId: string | null;
  issues: NoteIssue[];
}

export interface CreateNoteOptions {
  title?: string;
  body?: string;
}

export interface WorkspaceStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): WorkspaceSnapshot;
  load(): Promise<void>;
  open(id: string): Promise<void>;
  create(options?: CreateNoteOptions): Promise<void>;
  /** 同步界面语言：后续状态提示按该语言生成；默认 zh-Hans。 */
  setLocale?(locale: Locale): void;
  updateTitle(title: string): void;
  updateBody(body: string): void;
  setVerdict(verdict: Verdict): void;
  setStatus(status: NoteStatus): void;
  /** 手写文章简介；传 undefined 恢复按正文自动摘要。 */
  setSummary(summary: string | undefined): void;
  /** 给当前笔记追加一个手写标签（自动去掉开头 # 并去重）；不会改写正文。 */
  addTag(tag: string): void;
  setQuery(query: string): void;
  /** 删除笔记到回收站；已发布笔记会先自动撤回发布再删除，返回是否真的删掉。 */
  remove(id: string): Promise<boolean>;
  save(): Promise<boolean>;
  saveCopy(): Promise<void>;
  overwrite(): Promise<void>;
  reloadActive(): Promise<void>;
  search(): Note[];
}

export interface WorkspaceDeps {
  repository: NoteRepository;
  clock: Clock;
  ids: IdGenerator;
  watcher?: FileWatcher;
  /** 新建手写笔记时生成保真基线；未注入时笔记没有基线，进入审核会被闸门拒绝。 */
  baseline?: ManualBaseline;
  /**
   * 发布记录只读来源（与发布链路同一份 publish-log）：删除前据此判断是否已发布。
   * 发布状态以 publish-log 为准、不回写笔记 frontmatter。
   * 该依赖是必需项：删除守卫不能因为"某个组合根忘了接"而静默失效。
   */
  publishRecords: () => Promise<readonly Pick<PublishRecord, 'noteId' | 'status'>[]>;
  /**
   * 删除笔记时的彻底清理（RAG 发布记录、原件、导入残留、附件与概念）。
   * 组合根在 RAG 栈装配完成后回填；测试未注入时退回只移入回收站的旧行为。
   */
  lifecycle?: () => NoteLifecycle | null;
  /**
   * 已发布笔记直接删除时先执行撤回发布（移出文档、重建/重载索引、校验）。
   * 未注入时退回旧的“先撤回再删除”拒绝提示；失败记录 `failed` 始终拒绝。
   */
  withdraw?: (noteId: string) => Promise<void>;
}

/**
 * 明确的"没有发布记录"来源：只用于确实不存在发布链路的场景（纯预览/测试），
 * 显式写出取舍，而不是省略参数让守卫悄悄消失。
 */
export const noPublishedRecords = async (): Promise<
  readonly Pick<PublishRecord, 'noteId' | 'status'>[]
> => [];

function clone(note: Note): Note {
  return {
    ...note,
    tags: [...note.tags],
    source: { ...note.source },
    cleaning: { ...note.cleaning },
    rag: { ...note.rag },
  };
}

function blankNote(deps: WorkspaceDeps, options: CreateNoteOptions = {}): Note {
  const now = deps.clock.now();
  const title = options.title ?? translate('zh-Hans', 'service.workspace.untitledNote');
  return {
    id: deps.ids.next('note'),
    title,
    status: 'draft',
    verdict: 'open',
    tags: [],
    source: { kind: 'manual', path: '', sha256: '', importedAt: now },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: now,
    updatedAt: now,
    body: options.body ?? `# ${title}\n\n`,
  };
}

/**
 * 按快照搜索笔记：未保存的 active（标题/状态/结论/正文）要立即参与列表筛选，不能等落盘后再刷左侧。
 * 同时供 `store.search()` 与界面 `useMemo` 显式传快照缓存复用，避免把闭包读取藏进依赖推断。
 */
export function searchWorkspaceSnapshot(
  snapshot: Pick<WorkspaceSnapshot, 'notes' | 'active' | 'query'>,
): Note[] {
  const active = snapshot.active;
  const notes = active
    ? snapshot.notes.map((note) => (note.id === active.id ? active : note))
    : snapshot.notes;
  return searchNotes(notes, snapshot.query);
}

export function createWorkspaceStore(deps: WorkspaceDeps): WorkspaceStore {
  let currentLocale: Locale = 'zh-Hans';
  const tr = (key: MessageKey, params?: Readonly<Record<string, string | number>>): string =>
    translate(currentLocale, key, params);
  let snapshot: WorkspaceSnapshot = {
    status: 'loading',
    notes: [],
    active: null,
    query: '',
    dirty: false,
    conflict: false,
    message: translate('zh-Hans', 'service.workspace.loading'),
    error: null,
    retryDeleteId: null,
    issues: [],
  };
  let savedHash: string | undefined;
  let stopWatch: (() => void) | null = null;
  let writing = false;
  /** 每次编辑递增：写盘返回时据此判断期间是否又有新编辑。 */
  let revision = 0;
  /** 保存串行链：并发 save 排队执行，避免同一 expectedHash 被重复写入。 */
  let saveChain: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  function set(patch: Partial<WorkspaceSnapshot>) {
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) listener();
  }

  async function readAll(): Promise<Note[]> {
    const metas = await deps.repository.list();
    const notes = await Promise.all(metas.map((meta) => deps.repository.read(meta.id)));
    return notes.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }

  async function reloadActive(): Promise<void> {
    const active = snapshot.active;
    if (!active) return;
    try {
      const note = await deps.repository.read(active.id);
      savedHash = await deps.repository.hash(active.id);
      set({
        active: clone(note),
        notes: snapshot.notes.map((item) => (item.id === note.id ? note : item)),
        dirty: false,
        conflict: false,
        message: tr('service.workspace.reloaded'),
        error: null,
      });
    } catch (error) {
      set({
        error: toTouchstoneError(error).message,
        message: tr('service.workspace.reloadFailed'),
      });
    }
  }

  function stopWatching() {
    stopWatch?.();
    stopWatch = null;
  }

  async function startWatching(id: string) {
    stopWatching();
    if (!deps.watcher) return;
    try {
      const stop = await deps.watcher.watch(id, () => {
        void handleExternalChange(id);
      });
      if (snapshot.active?.id === id) {
        stopWatch = stop;
      } else {
        stop();
      }
    } catch {
      // 监听不可用时不阻塞打开；保存时仍有哈希冲突校验。
    }
  }

  async function handleExternalChange(id: string) {
    const active = snapshot.active;
    if (!active || active.id !== id || writing) return;
    const diskHash = await deps.repository.hash(id).catch(() => null);
    if (diskHash === null || diskHash === savedHash) return;
    if (!snapshot.dirty) {
      await reloadActive();
      return;
    }
    set({ conflict: true, dirty: true, message: tr('service.workspace.externalChanged') });
  }

  async function persist(target: Note, startRevision: number): Promise<boolean> {
    const next = { ...clone(target), updatedAt: deps.clock.now() };
    try {
      writing = true;
      const result = await deps.repository.write(next, { expectedHash: savedHash });
      savedHash = result.hash;
      // 写盘期间可能又有新编辑：只有内容仍是本次快照时才替换 active 并清除 dirty，
      // 否则保留新正文与「未保存」，避免旧快照把新编辑覆盖掉。
      const current = snapshot.active;
      if (current !== null && current.id === next.id && revision === startRevision) {
        set({
          active: next,
          notes: snapshot.notes.map((note) => (note.id === next.id ? next : note)),
          dirty: false,
          conflict: false,
          message: tr('service.workspace.saved'),
          error: null,
        });
      } else {
        // 列表同样要同步为本次已落盘的版本：active 可能带着更新的编辑或已切到别的笔记，
        // 但 notes 里该条目必须与磁盘一致，否则搜索/自动保存比较会拿到旧版本。
        set({
          conflict: false,
          notes: snapshot.notes.map((note) => (note.id === next.id ? next : note)),
          message: tr('service.workspace.savedUnsynced'),
          error: null,
        });
      }
      return true;
    } catch (error) {
      const mapped = toTouchstoneError(error);
      if (mapped.code === 'STATE_INVALID') {
        set({ conflict: true, dirty: true, message: tr('service.workspace.conflictBlocked') });
      } else {
        set({ error: mapped.message, message: tr('service.workspace.saveFailed') });
      }
      return false;
    } finally {
      writing = false;
    }
  }

  /**
   * 保存排队执行：内容与版本号在调用瞬间同步捕获（此时才是用户看到的状态），
   * 写盘排队串行，避免同一 expectedHash 被并发写入而产生伪冲突。
   */
  function saveCurrent(): Promise<boolean> {
    const target = snapshot.active;
    // 没有未保存修改时不写盘：页面隐藏/卸载的兜底保存与手动保存在干净状态下都应是无操作，
    // 否则每次切后台都会重写当前笔记并把 updatedAt 改成当前时间。
    if (!target || !snapshot.dirty) return Promise.resolve(true);
    const startRevision = revision;
    const run = saveChain.then(() => persist(target, startRevision));
    // persist 内部已捕获全部异常，这里只需推进队列。
    saveChain = run.then(() => undefined);
    return run;
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    getSnapshot() {
      return snapshot;
    },

    async load() {
      set({ status: 'loading', message: tr('service.workspace.loading'), error: null });
      try {
        const notes = await readAll();
        const issues = await deps.repository.listInvalid();
        const base = notes.length
          ? tr('service.workspace.loadedNotes', { count: notes.length })
          : tr('service.workspace.empty');
        set({
          status: 'ready',
          notes,
          issues,
          message: issues.length
            ? tr('service.workspace.loadedWithIssues', { base, count: issues.length })
            : base,
        });
      } catch (error) {
        set({
          status: 'error',
          error: toTouchstoneError(error).message,
          message: tr('service.workspace.loadFailed'),
        });
      }
    },

    async open(id) {
      if (snapshot.dirty && !(await saveCurrent())) return;
      const note = snapshot.notes.find((item) => item.id === id);
      if (!note) return;
      try {
        savedHash = await deps.repository.hash(id);
        set({ active: clone(note), dirty: false, conflict: false, error: null, message: '' });
        await startWatching(id);
      } catch (error) {
        set({
          error: toTouchstoneError(error).message,
          message: tr('service.workspace.openFailed'),
        });
      }
    },

    async create(options) {
      if (snapshot.dirty && !(await saveCurrent())) return;
      const note = blankNote(deps, options);
      if (deps.baseline) {
        try {
          const baseline = await deps.baseline.record(note);
          note.cleaning = { mode: 'fidelity', report: baseline.path, coverage: baseline.coverage };
        } catch (error) {
          set({
            error: toTouchstoneError(error).message,
            message: tr('service.workspace.baselineFailed'),
          });
          return;
        }
      }
      try {
        const result = await deps.repository.write(note);
        savedHash = result.hash;
        set({
          status: 'ready',
          notes: [note, ...snapshot.notes],
          active: clone(note),
          dirty: false,
          conflict: false,
          error: null,
          message: tr('service.workspace.created'),
        });
        await startWatching(note.id);
      } catch (error) {
        set({
          error: toTouchstoneError(error).message,
          message: tr('service.workspace.createFailed'),
        });
      }
    },

    setLocale(locale) {
      currentLocale = locale;
    },

    updateTitle(title) {
      if (!snapshot.active) return;
      revision += 1;
      set({
        active: { ...snapshot.active, title },
        dirty: true,
        message: tr('service.workspace.unsaved'),
      });
    },

    updateBody(body) {
      if (!snapshot.active) return;
      revision += 1;
      set({
        active: { ...snapshot.active, body },
        dirty: true,
        message: tr('service.workspace.unsaved'),
      });
    },

    setVerdict(verdict) {
      if (!snapshot.active) return;
      revision += 1;
      set({
        active: { ...snapshot.active, verdict },
        dirty: true,
        message: tr('service.workspace.unsaved'),
      });
    },

    setStatus(status) {
      if (!snapshot.active) return;
      revision += 1;
      set({
        active: { ...snapshot.active, status },
        dirty: true,
        message: tr('service.workspace.unsaved'),
      });
    },

    setSummary(summary) {
      if (!snapshot.active) return;
      revision += 1;
      const next = { ...snapshot.active };
      if (summary === undefined) delete next.summary;
      else next.summary = summary;
      set({ active: next, dirty: true, message: tr('service.workspace.unsaved') });
    },

    addTag(tag) {
      if (!snapshot.active) return;
      const normalized = tag.trim().replace(/^#+/, '').trim();
      if (normalized === '' || snapshot.active.tags.includes(normalized)) return;
      revision += 1;
      set({
        active: { ...snapshot.active, tags: [...snapshot.active.tags, normalized] },
        dirty: true,
        message: tr('service.workspace.unsaved'),
      });
    },

    setQuery(query) {
      set({ query });
    },

    async remove(id) {
      const target =
        snapshot.active?.id === id
          ? snapshot.active
          : snapshot.notes.find((note) => note.id === id);
      if (!target) return false;
      set({ retryDeleteId: null });
      const result = await deleteNote(deps, target, currentLocale);
      if (!result.ok) {
        set({
          error: result.error,
          message: tr('service.workspace.deleteFailed'),
          ...(result.retryable ? { retryDeleteId: id } : {}),
        });
        return false;
      }
      const wasActive = snapshot.active?.id === id;
      if (wasActive) {
        stopWatching();
        savedHash = undefined;
      }
      set({
        notes: snapshot.notes.filter((note) => note.id !== id),
        ...(wasActive ? { active: null, dirty: false, conflict: false } : {}),
        retryDeleteId: null,
        message: result.message,
        error: null,
      });
      return true;
    },

    save: saveCurrent,

    async saveCopy() {
      const active = snapshot.active;
      if (!active) return;
      const startRevision = revision;
      const now = deps.clock.now();
      const copyTitle = tr('service.workspace.copyTitle', { title: active.title });
      const copy: Note = {
        ...clone(active),
        id: deps.ids.next('note'),
        title: copyTitle,
        createdAt: now,
        updatedAt: now,
        // 副本正文以新笔记为准：清掉手写简介，右栏回到按正文自动摘要。
        summary: undefined,
        // 副本是新笔记：不继承原笔记的发布身份，否则会被误当成已发布文档。
        rag: {
          docId: null,
          publishedTitle: null,
          publishedAt: null,
          contentHash: null,
          workspace: active.rag.workspace,
        },
      };
      try {
        const result = await deps.repository.write(copy);
        const current = snapshot.active;
        // 写盘期间可能切到别的笔记或继续编辑：只有仍停在被复制的原笔记时才切到副本，
        // 否则不能把用户新打开的笔记顶掉；写盘期间的新编辑同样要带入副本并保持未保存。
        const stillSource = current !== null && current.id === active.id;
        const editedDuringWrite = stillSource && revision !== startRevision;
        if (stillSource) {
          savedHash = result.hash;
          set({
            active: editedDuringWrite
              ? {
                  ...clone(current),
                  id: copy.id,
                  title: tr('service.workspace.copyTitle', { title: current.title }),
                  createdAt: copy.createdAt,
                  updatedAt: copy.updatedAt,
                  summary: undefined,
                  rag: { ...copy.rag },
                }
              : copy,
            notes: [copy, ...snapshot.notes],
            dirty: editedDuringWrite,
            conflict: false,
            message: editedDuringWrite
              ? tr('service.workspace.copySavedDirty')
              : tr('service.workspace.copySaved'),
            error: null,
          });
        } else {
          set({
            notes: [copy, ...snapshot.notes],
            message: tr('service.workspace.copySaved'),
            error: null,
          });
        }
        await startWatching(copy.id);
      } catch (error) {
        set({
          error: toTouchstoneError(error).message,
          message: tr('service.workspace.copyFailed'),
        });
      }
    },

    async overwrite() {
      const active = snapshot.active;
      if (!active) return;
      const startRevision = revision;
      const next = { ...clone(active), updatedAt: deps.clock.now() };
      try {
        writing = true;
        const result = await deps.repository.write(next);
        const current = snapshot.active;
        // 写盘期间可能切走或继续编辑：磁盘已落为 next，但 active 与 savedHash 不能被旧快照覆盖。
        const stillActive = current !== null && current.id === next.id;
        const editedDuringWrite = stillActive && revision !== startRevision;
        if (stillActive) savedHash = result.hash;
        set({
          ...(stillActive && !editedDuringWrite
            ? {
                active: next,
                dirty: false,
                conflict: false,
                message: tr('service.workspace.overwritten'),
              }
            : stillActive
              ? { dirty: true, conflict: false, message: tr('service.workspace.overwrittenDirty') }
              : { message: tr('service.workspace.overwritten') }),
          notes: snapshot.notes.map((note) => (note.id === next.id ? next : note)),
          error: null,
        });
      } catch (error) {
        set({
          error: toTouchstoneError(error).message,
          message: tr('service.workspace.overwriteFailed'),
        });
      } finally {
        writing = false;
      }
    },

    reloadActive,

    search() {
      return searchWorkspaceSnapshot(snapshot);
    },
  };
}
