import type { Note } from '@kernel';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import type { WorkspaceStore, WorkspaceSnapshot } from '@services';
import { renderWithServices } from '../test/render';
import { createTestServices } from '../test/services';
import { WorkspaceView } from './WorkspaceView';

const services = createTestServices();

const captured: {
  noteList?: Record<string, unknown>;
  stage?: Record<string, unknown>;
  rail?: Record<string, unknown>;
  palette?: { open: boolean };
  writing?: Record<string, unknown>;
  publishPanel?: Record<string, unknown>;
} = {};

vi.mock('./notes/NoteList', () => ({
  NoteList: (props: Record<string, unknown>) => {
    captured.noteList = props;
    return (
      <div data-testid="note-list">
        <button onClick={() => (props.onTag as (tag: string) => void)('备份')}>tag-backup</button>
      </div>
    );
  },
}));

vi.mock('./reading/ArticleStage', () => ({
  ArticleStage: (props: Record<string, unknown>) => {
    captured.stage = props;
    return (
      <div data-testid="stage">
        <button onClick={() => (props.onOpenWiki as (t: string) => void)('另一篇')}>
          open-wiki-2
        </button>
        <button onClick={() => (props.onOpenWiki as (t: string) => void)('不存在')}>
          open-missing-wiki
        </button>
        <button onClick={() => (props.onOpenTag as (t: string) => void)('备份')}>stage-tag</button>
        <button onClick={() => (props.onBodyChange as (v: string) => void)('新正文')}>
          change-body
        </button>
        <button onClick={() => (props.onSave as () => void)()}>stage-save</button>
        <button onClick={() => (props.onScrollRatio as (r: number) => void)(0.5)}>scroll</button>
      </div>
    );
  },
}));

vi.mock('./rail/ReviewRail', () => ({
  ReviewRail: (props: Record<string, unknown>) => {
    captured.rail = props;
    const article = props.article as {
      onOpenNote(id: string): void;
      onOpenTag(tag: string): void;
      onTagAdd(tag: string): void;
      onBack(): void;
    } | null;
    return (
      <div data-testid="rail">
        <button onClick={() => article?.onOpenNote('n2')}>open-n2</button>
        <button onClick={() => article?.onOpenTag('备份')}>rail-tag</button>
        <button onClick={() => article?.onTagAdd('新标签')}>rail-add-tag</button>
        <button onClick={() => article?.onBack()}>rail-back</button>
        <button onClick={() => (props.onImported as () => void)()}>rail-imported</button>
      </div>
    );
  },
}));

vi.mock('./publish/PublishPanel', () => ({
  PublishPanel: (props: Record<string, unknown>) => {
    captured.publishPanel = props;
    const change = props.onSyncStateChange as
      ((phase: 'syncing' | 'failed' | null) => void) | undefined;
    return (
      <div data-testid="publish-panel">
        publish-panel
        <button onClick={() => change?.('failed')}>sync-failed</button>
        <button onClick={() => change?.(null)}>sync-clear</button>
      </div>
    );
  },
}));

vi.mock('./write/WritingPanel', () => ({
  WritingPanel: (props: Record<string, unknown>) => {
    captured.writing = props;
    return (
      <div data-testid="writing-panel">
        <button onClick={() => (props.onAccept as (text: string) => void)('模型改写')}>
          accept-writing
        </button>
        <button onClick={() => (props.onClose as () => void)()}>close-writing</button>
        <button onClick={() => (props.onNotice as (message: string) => void)('写作通知')}>
          notice-writing
        </button>
      </div>
    );
  },
}));

vi.mock('./staging/BaselinePanel', () => ({
  BaselinePanel: () => <div data-testid="baseline-panel">baseline-panel</div>,
}));

const autosave = { status: 'idle' as 'idle' | 'saving' | 'error' };
const autosaveInput = vi.hoisted(() => ({
  value: '',
  savedValue: null as string | null,
  isConflict: undefined as (() => boolean) | undefined,
}));
vi.mock('./editor/useAutosave', () => ({
  autosaveSignature: (note: { title: string; body: string; status: string; verdict: string }) =>
    JSON.stringify([note.title, note.body, note.status, note.verdict]),
  useAutosave: (input: {
    value: string;
    savedValue: string | null;
    isConflict?: () => boolean;
  }) => {
    autosaveInput.value = input.value;
    autosaveInput.savedValue = input.savedValue;
    autosaveInput.isConflict = input.isConflict;
    return { status: autosave.status, saveNow: vi.fn(async () => true) };
  },
}));

function sample(overrides: Partial<Note> = {}): Note {
  return {
    id: 'n1',
    title: '备份策略',
    status: 'draft',
    verdict: 'open',
    tags: ['备份'],
    source: { kind: 'manual', path: '', sha256: '', importedAt: 'now' },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: 'now',
    updatedAt: 'now',
    body: '正文内容',
    ...overrides,
  };
}

function fakeStore(snapshot: Partial<WorkspaceSnapshot> = {}) {
  let current: WorkspaceSnapshot = {
    status: 'ready',
    notes: [sample()],
    active: sample(),
    query: '',
    dirty: false,
    conflict: false,
    message: '已保存',
    error: null,
    retryDeleteId: null,
    issues: [],
    ...snapshot,
  };
  const store = {
    subscribe: vi.fn(() => () => {}),
    getSnapshot: vi.fn(() => current),
    load: vi.fn(async () => {}),
    open: vi.fn(async (id: string) => {
      const target = current.notes.find((note) => note.id === id);
      if (target) current = { ...current, active: target, dirty: false };
    }),
    create: vi.fn(async () => {}),
    updateTitle: vi.fn(),
    updateBody: vi.fn(),
    setVerdict: vi.fn(),
    setStatus: vi.fn(),
    setSummary: vi.fn(),
    addTag: vi.fn(),
    setQuery: vi.fn(),
    remove: vi.fn(async () => true),
    save: vi.fn(async () => true),
    saveCopy: vi.fn(async () => {}),
    overwrite: vi.fn(async () => {}),
    reloadActive: vi.fn(async () => {}),
    search: vi.fn(() => current.notes),
  } satisfies WorkspaceStore;
  return {
    store,
    setSnapshot(patch: Partial<WorkspaceSnapshot>) {
      current = { ...current, ...patch };
    },
  };
}

const panel = { collapsed: false, toggle: vi.fn() };
const palette = { open: false, toggle: vi.fn(), close: vi.fn() };

function renderView(
  store: WorkspaceStore,
  props: Partial<Parameters<typeof WorkspaceView>[0]> = {},
) {
  return renderWithServices(
    <WorkspaceView
      store={store}
      palette={palette}
      theme="light"
      onToggleTheme={vi.fn()}
      sidebar={panel}
      rail={panel}
      {...props}
    />,
    services,
  );
}

beforeEach(() => {
  captured.noteList = undefined;
  captured.stage = undefined;
  captured.rail = undefined;
  captured.writing = undefined;
  palette.open = false;
  autosave.status = 'idle';
  vi.restoreAllMocks();
});

test('标签筛选按正文内联标签过滤笔记列表', async () => {
  const { store } = fakeStore({
    notes: [sample(), sample({ id: 'n2', title: '无标签', tags: [], body: '#未收录标签' })],
  });
  renderView(store);
  await userEvent.click(screen.getByRole('button', { name: 'tag-backup' }));
  expect((captured.noteList?.tagFilter as string) ?? null).toBe('备份');
  expect((captured.noteList?.notes as Note[]).map((n) => n.id)).toEqual(['n1']);
});

test('标签筛选在编辑正文重渲染时复用内联标签缓存并保持过滤结果', async () => {
  const first = sample();
  const second = sample({ id: 'n2', title: '无标签', tags: [], body: '#未收录标签' });
  const { store, setSnapshot } = fakeStore({ notes: [first, second], active: first });
  const element = () => (
    <WorkspaceView
      store={store}
      palette={palette}
      theme="light"
      onToggleTheme={vi.fn()}
      sidebar={panel}
      rail={panel}
    />
  );
  const view = renderWithServices(element(), services);
  await userEvent.click(screen.getByRole('button', { name: 'tag-backup' }));
  expect((captured.noteList?.notes as Note[]).map((n) => n.id)).toEqual(['n1']);
  // 编辑当前笔记触发快照更新：列表中的笔记对象引用不变，内联标签命中缓存，过滤结果保持一致。
  setSnapshot({
    active: { ...first, body: '正文修改 #未收录标签' },
    dirty: true,
    message: '未保存',
  });
  view.rerender(element());
  expect((captured.noteList?.notes as Note[]).map((n) => n.id)).toEqual(['n1']);
  expect((captured.noteList?.tagFilter as string) ?? null).toBe('备份');
});
test('命令面板动作：新建、保存、切主题、切分栏、切大纲、复制双链、打开笔记', async () => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  const onToggleTheme = vi.fn();
  const { store } = fakeStore({ notes: [sample(), sample({ id: 'n2', title: '' })] });
  const open = () => {
    palette.open = true;
    return renderView(store, { onToggleTheme });
  };

  let view = open();
  expect(screen.getByRole('dialog', { name: '命令面板' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /新建笔记/ }));
  expect(store.create).toHaveBeenCalled();
  view.unmount();

  view = open();
  await userEvent.click(screen.getByRole('button', { name: /保存当前笔记/ }));
  expect(store.save).toHaveBeenCalled();
  view.unmount();

  view = open();
  await userEvent.click(screen.getByRole('button', { name: /切换主题/ }));
  expect(onToggleTheme).toHaveBeenCalled();
  view.unmount();

  view = open();
  await userEvent.click(screen.getByRole('button', { name: /切换分栏预览/ }));
  expect(captured.stage).toBeDefined();
  view.unmount();

  view = open();
  await userEvent.click(screen.getByRole('button', { name: /显示\/隐藏大纲/ }));
  expect(captured.stage?.showOutline).toBe(false);
  view.unmount();

  view = open();
  await userEvent.click(screen.getByRole('button', { name: /复制当前笔记双链/ }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('[[备份策略]]'));
  view.unmount();

  view = open();
  await userEvent.click(screen.getByRole('button', { name: '打开：未命名笔记' }));
  expect(store.open).toHaveBeenCalledWith('n2');
  view.unmount();

  view = open();
  await userEvent.click(screen.getByRole('button', { name: '打开：备份策略' }));
  expect(store.open).toHaveBeenCalledWith('n1');
  view.unmount();

  writeText.mockRejectedValueOnce(new Error('denied'));
  view = open();
  await userEvent.click(screen.getByRole('button', { name: /复制当前笔记双链/ }));
  await waitFor(() => expect(screen.getByText('复制失败')).toBeInTheDocument());
  view.unmount();
});
