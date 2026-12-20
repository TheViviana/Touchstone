import type { Note, NoteStatus, Verdict } from '@kernel';
import { searchNotes, toTouchstoneError } from '@kernel';
import type { Clock, IdGenerator, NoteRepository } from '@ports';

export interface WorkspaceSnapshot {
  status: 'loading' | 'ready' | 'error';
  notes: Note[];
  active: Note | null;
  query: string;
  dirty: boolean;
  conflict: boolean;
  message: string;
  error: string | null;
}

export interface WorkspaceStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): WorkspaceSnapshot;
  load(): Promise<void>;
  open(id: string): Promise<void>;
  create(): Promise<void>;
  updateTitle(title: string): void;
  updateBody(body: string): void;
  setVerdict(verdict: Verdict): void;
  setStatus(status: NoteStatus): void;
  setQuery(query: string): void;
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
}

function clone(note: Note): Note {
  return {
    ...note,
    tags: [...note.tags],
    source: { ...note.source },
    cleaning: { ...note.cleaning },
    rag: { ...note.rag },
  };
}

function blankNote(deps: WorkspaceDeps): Note {
  const now = deps.clock.now();
  return {
    id: deps.ids.next('note'),
    title: '未命名笔记',
    status: 'draft',
    verdict: 'open',
    tags: [],
    source: { kind: 'manual', path: '', sha256: '', importedAt: now },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: now,
    updatedAt: now,
    body: '# 未命名笔记\n\n',
  };
}

export function createWorkspaceStore(deps: WorkspaceDeps): WorkspaceStore {
  let snapshot: WorkspaceSnapshot = {
    status: 'loading',
    notes: [],
    active: null,
    query: '',
    dirty: false,
    conflict: false,
    message: '正在读取工作区…',
    error: null,
  };
  let savedHash: string | undefined;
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

  async function saveCurrent(): Promise<boolean> {
    const active = snapshot.active;
    if (!active) return true;
    const next = { ...clone(active), updatedAt: deps.clock.now() };
    try {
      const result = await deps.repository.write(next, { expectedHash: savedHash });
      savedHash = result.hash;
      const notes = snapshot.notes.map((note) => (note.id === next.id ? next : note));
      set({
        active: next,
        notes,
        dirty: false,
        conflict: false,
        message: '已保存',
        error: null,
      });
      return true;
    } catch (error) {
      const mapped = toTouchstoneError(error);
      if (mapped.code === 'STATE_INVALID') {
        set({ conflict: true, dirty: true, message: '文件已被外部修改，需选择处理方式' });
      } else {
        set({ error: mapped.message, message: '保存失败' });
      }
      return false;
    }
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
      set({ status: 'loading', message: '正在读取工作区…', error: null });
      try {
        const notes = await readAll();
        set({
          status: 'ready',
          notes,
          message: notes.length ? `已加载 ${notes.length} 篇笔记` : '工作区为空，新建一篇笔记开始',
        });
      } catch (error) {
        set({
          status: 'error',
          error: toTouchstoneError(error).message,
          message: '工作区读取失败',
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
      } catch (error) {
        set({ error: toTouchstoneError(error).message, message: '打开失败' });
      }
    },

    async create() {
      if (snapshot.dirty && !(await saveCurrent())) return;
      const note = blankNote(deps);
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
          message: '已新建笔记',
        });
      } catch (error) {
        set({ error: toTouchstoneError(error).message, message: '新建失败' });
      }
    },

    updateTitle(title) {
      if (!snapshot.active) return;
      set({ active: { ...snapshot.active, title }, dirty: true, message: '未保存' });
    },

    updateBody(body) {
      if (!snapshot.active) return;
      set({ active: { ...snapshot.active, body }, dirty: true, message: '未保存' });
    },

    setVerdict(verdict) {
      if (!snapshot.active) return;
      set({ active: { ...snapshot.active, verdict }, dirty: true, message: '未保存' });
    },

    setStatus(status) {
      if (!snapshot.active) return;
      set({ active: { ...snapshot.active, status }, dirty: true, message: '未保存' });
    },

    setQuery(query) {
      set({ query });
    },

    save: saveCurrent,

    async saveCopy() {
      const active = snapshot.active;
      if (!active) return;
      const now = deps.clock.now();
      const copy: Note = {
        ...clone(active),
        id: deps.ids.next('note'),
        title: `${active.title}（副本）`,
        createdAt: now,
        updatedAt: now,
      };
      try {
        const result = await deps.repository.write(copy);
        savedHash = result.hash;
        set({
          active: copy,
          notes: [copy, ...snapshot.notes],
          dirty: false,
          conflict: false,
          message: '已另存副本',
          error: null,
        });
      } catch (error) {
        set({ error: toTouchstoneError(error).message, message: '另存副本失败' });
      }
    },

    async overwrite() {
      const active = snapshot.active;
      if (!active) return;
      const next = { ...clone(active), updatedAt: deps.clock.now() };
      try {
        const result = await deps.repository.write(next);
        savedHash = result.hash;
        set({
          active: next,
          notes: snapshot.notes.map((note) => (note.id === next.id ? next : note)),
          dirty: false,
          conflict: false,
          message: '已强制覆盖',
          error: null,
        });
      } catch (error) {
        set({ error: toTouchstoneError(error).message, message: '覆盖失败' });
      }
    },

    async reloadActive() {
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
          message: '已重新加载磁盘版本',
          error: null,
        });
      } catch (error) {
        set({ error: toTouchstoneError(error).message, message: '重新加载失败' });
      }
    },

    search() {
      return searchNotes(snapshot.notes, snapshot.query);
    },
  };
}
