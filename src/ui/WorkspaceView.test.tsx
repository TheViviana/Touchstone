import type { Note } from '@kernel';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import type { WorkspaceStore, WorkspaceSnapshot } from '@services';
import type { PublishPipeline, TranslateService, WritingService } from '@services';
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
  PublishPanel: () => <div data-testid="publish-panel">publish-panel</div>,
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

test('加载中、错误与空态展示，并可新建笔记', async () => {
  const loading = fakeStore({ status: 'loading', active: null, notes: [] });
  const { unmount } = renderView(loading.store);
  expect(screen.getByText('正在读取工作区…')).toBeInTheDocument();
  unmount();

  const errored = fakeStore({ status: 'error', active: null, notes: [], error: '磁盘不可写' });
  renderView(errored.store);
  expect(screen.getByRole('alert')).toHaveTextContent('磁盘不可写');
  await userEvent.click(screen.getByRole('button', { name: '新建笔记' }));
  expect(errored.store.create).toHaveBeenCalled();
});

test('标题、状态、结论与删除确认都走 store，取消不删除', async () => {
  const { store } = fakeStore();
  renderView(store);

  await userEvent.type(screen.getByLabelText('笔记标题'), 'X');
  expect(store.updateTitle).toHaveBeenCalled();
  await userEvent.selectOptions(screen.getByLabelText('笔记状态'), 'cleaned');
  expect(store.setStatus).toHaveBeenCalledWith('cleaned');
  await userEvent.click(screen.getByRole('button', { name: '支持' }));
  expect(store.setVerdict).toHaveBeenCalledWith('supported');

  await userEvent.click(screen.getByTestId('delete-note'));
  await userEvent.click(screen.getByRole('button', { name: '取消' }));
  expect(store.remove).not.toHaveBeenCalled();
  expect(screen.queryByTestId('delete-confirm')).not.toBeInTheDocument();
});

test('只改标题也进入自动保存比较，不等正文变化才保存', () => {
  const { store } = fakeStore({
    notes: [sample({ title: '旧标题' })],
    active: sample({ title: '新标题' }),
  });
  renderView(store);
  expect(autosaveInput.value).toContain('新标题');
  expect(autosaveInput.savedValue).toContain('旧标题');
  expect(autosaveInput.value).not.toBe(autosaveInput.savedValue);
});

test('已入库笔记状态锁定，不渲染状态下拉框', () => {
  const locked = fakeStore({ active: sample({ status: 'reviewed' }) });
  renderView(locked.store);
  expect(screen.getByTestId('status-locked')).toBeInTheDocument();
  expect(screen.queryByLabelText('笔记状态')).not.toBeInTheDocument();
});

test('自动保存状态与提示文案按优先级展示', async () => {
  autosave.status = 'saving';
  const { store, setSnapshot } = fakeStore();
  const { unmount } = renderView(store);
  expect(screen.getByText('自动保存中…')).toBeInTheDocument();
  // 保存失败时用快照冲突标记区分冲突与普通写失败。
  expect(autosaveInput.isConflict?.()).toBe(false);
  unmount();

  autosave.status = 'error';
  const errorView = renderView(fakeStore().store);
  expect(screen.getByText('自动保存失败')).toBeInTheDocument();
  errorView.unmount();

  autosave.status = 'idle';
  const dirty = fakeStore({ dirty: true, message: '已保存' });
  const dirtyView = renderView(dirty.store);
  expect(screen.getByText('未保存 · 将自动保存')).toBeInTheDocument();
  dirtyView.unmount();

  setSnapshot({ dirty: false, message: '已同步' });
  renderView(store);
  expect(screen.getByText('已同步')).toBeInTheDocument();
});

test('操作提示走底部 toast，不覆盖自动保存状态，并自动收起', async () => {
  autosave.status = 'idle';
  const { store } = fakeStore({ dirty: false, message: '已保存' });
  renderView(store);
  expect(screen.queryByTestId('workspace-toast')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'open-missing-wiki' }));
  const toast = screen.getByTestId('workspace-toast');
  expect(toast).toHaveTextContent('未找到笔记「不存在」');
  expect(toast).toHaveAttribute('role', 'status');
  expect(document.querySelector('.editor-meta')).toHaveTextContent('已保存');
  await waitFor(() => expect(screen.queryByTestId('workspace-toast')).toBeNull(), {
    timeout: 4000,
  });
});

test('冲突横幅的三个操作各自调用对应 store 方法', async () => {
  const { store } = fakeStore({ conflict: true });
  renderView(store);
  expect(screen.getByText(/磁盘文件已被外部修改/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '放弃本地' }));
  await userEvent.click(screen.getByRole('button', { name: '另存副本' }));
  await userEvent.click(screen.getByRole('button', { name: '强制覆盖' }));
  expect(store.reloadActive).toHaveBeenCalled();
  expect(store.saveCopy).toHaveBeenCalled();
  expect(store.overwrite).toHaveBeenCalled();
});

test('注入清洗、发布、翻译与写作入口时渲染对应区域', async () => {
  const { store } = fakeStore({
    active: sample({ cleaning: { mode: 'fidelity', report: '报告', coverage: 0.9 } }),
  });
  const pipeline: PublishPipeline = {
    publish: vi.fn(),
    withdraw: vi.fn(),
    records: vi.fn(async () => []),
  };
  const translate: TranslateService = { start: vi.fn(async () => {}), cancel: vi.fn() };
  const writing = {
    listPacks: vi.fn(async () => []),
    loadPack: vi.fn(async () => null),
    validatePack: vi.fn(),
    savePack: vi.fn(),
    generate: vi.fn(),
    generations: vi.fn(async () => []),
  } as unknown as WritingService;
  const cleaning = { measure: vi.fn(), promote: vi.fn() } as never;
  renderView(store, { publish: pipeline, translate, writing, cleaning });
  expect(screen.getByTestId('publish-panel')).toBeInTheDocument();
  expect(screen.getByTestId('baseline-panel')).toBeInTheDocument();
  await waitFor(() => expect(pipeline.records).toHaveBeenCalled());
  expect(screen.getByRole('button', { name: '翻译正文' })).toBeEnabled();

  const toggle = screen.getByRole('button', { name: 'AI 写作' });
  expect(screen.queryByTestId('writing-panel')).not.toBeInTheDocument();
  await userEvent.click(toggle);
  expect(screen.getByTestId('writing-panel')).toBeInTheDocument();
  expect(captured.writing?.noteId).toBe('n1');

  await userEvent.click(screen.getByRole('button', { name: 'accept-writing' }));
  expect(store.updateBody).toHaveBeenCalledWith('模型改写');
  await waitFor(() => expect(store.save).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByText('已接受生成内容并写入正文')).toBeInTheDocument());

  vi.mocked(store.save).mockResolvedValueOnce(false);
  await userEvent.click(screen.getByRole('button', { name: 'accept-writing' }));
  await waitFor(() =>
    expect(screen.getByText('已接受内容，但保存失败，请检查磁盘状态')).toBeInTheDocument(),
  );

  await userEvent.click(screen.getByRole('button', { name: 'notice-writing' }));
  expect(screen.getByText('写作通知')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'close-writing' }));
  expect(screen.queryByTestId('writing-panel')).not.toBeInTheDocument();
});

test('发布记录读取失败时清空发布标记而不影响页面', async () => {
  const { store } = fakeStore();
  const pipeline: PublishPipeline = {
    publish: vi.fn(),
    withdraw: vi.fn(),
    records: vi.fn(async () => {
      throw new Error('读取失败');
    }),
  };
  renderView(store, { publish: pipeline });
  await waitFor(() => expect(pipeline.records).toHaveBeenCalled());
  expect((captured.noteList?.publishStatus as Record<string, string>) ?? {}).toEqual({});
});

test('发布记录成功时下发给列表标记', async () => {
  const { store } = fakeStore();
  const pipeline: PublishPipeline = {
    publish: vi.fn(),
    withdraw: vi.fn(),
    records: vi.fn(async () => [{ noteId: 'n1', status: 'published' }] as never),
  };
  renderView(store, { publish: pipeline });
  await waitFor(() => expect(captured.noteList?.publishStatus).toEqual({ n1: 'published' }));
});

test('已发布笔记的删除确认提示会先自动撤回，确认按钮为撤回并删除', async () => {
  const { store } = fakeStore();
  const pipeline: PublishPipeline = {
    publish: vi.fn(),
    withdraw: vi.fn(),
    records: vi.fn(async () => [{ noteId: 'n1', status: 'published' }] as never),
  };
  renderView(store, { publish: pipeline });
  await waitFor(() => expect(captured.noteList?.publishStatus).toEqual({ n1: 'published' }));

  await userEvent.click(screen.getByTestId('delete-note'));
  expect(screen.getByTestId('delete-confirm')).toHaveTextContent('先自动撤回发布');
  const confirm = screen.getByTestId('delete-confirm-yes');
  expect(confirm).toHaveTextContent('撤回并删除');
  await userEvent.click(confirm);
  expect(store.remove).toHaveBeenCalledWith('n1');
});

test('站内跳转、返回栈与未找到笔记提示', async () => {
  const { store } = fakeStore({ notes: [sample(), sample({ id: 'n2', title: '另一篇' })] });
  renderView(store);

  await userEvent.click(screen.getByRole('button', { name: 'rail-back' }));
  expect(store.open).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole('button', { name: 'open-wiki-2' }));
  expect(store.open).toHaveBeenCalledWith('n2');
  await waitFor(() =>
    expect((captured.rail?.article as { backTitle: string }).backTitle).toBe('备份策略'),
  );

  await userEvent.click(screen.getByRole('button', { name: 'rail-back' }));
  expect(store.open).toHaveBeenCalledWith('n1');

  // 打开失败（没有真正切到目标笔记）时不压栈，返回栈保持为空。
  store.open.mockImplementationOnce(async () => {});
  await userEvent.click(screen.getByRole('button', { name: 'open-wiki-2' }));
  await waitFor(() =>
    expect((captured.rail?.article as { backTitle: string | null }).backTitle).toBeNull(),
  );
  await userEvent.click(screen.getByRole('button', { name: 'rail-back' }));
  expect(store.open).toHaveBeenCalledTimes(3);

  await userEvent.click(screen.getByRole('button', { name: 'open-missing-wiki' }));
  expect(screen.getByText('未找到笔记「不存在」')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'rail-tag' }));
  expect(captured.noteList?.tagFilter).toBe('备份');
  await userEvent.click(screen.getByRole('button', { name: 'rail-add-tag' }));
  expect(store.addTag).toHaveBeenCalledWith('新标签');
  await userEvent.click(screen.getByRole('button', { name: 'change-body' }));
  expect(store.updateBody).toHaveBeenCalledWith('新正文');
  await userEvent.click(screen.getByRole('button', { name: 'stage-save' }));
  expect(store.save).toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'rail-imported' }));
});

test('顶部栏按钮：视图模式、大纲、保存与删除确认', async () => {
  const { store } = fakeStore({ dirty: true });
  renderView(store);
  await userEvent.click(screen.getByRole('button', { name: '分栏模式' }));
  await userEvent.click(screen.getByRole('button', { name: '编辑模式' }));
  await userEvent.click(screen.getByRole('button', { name: '切换大纲' }));
  await userEvent.click(screen.getByRole('button', { name: '保存' }));
  expect(store.save).toHaveBeenCalled();
  expect(captured.stage?.showOutline).toBe(false);

  await userEvent.click(screen.getByTestId('delete-note'));
  await userEvent.click(screen.getByTestId('delete-confirm-yes'));
  expect(store.remove).toHaveBeenCalledWith('n1');

  const failing = fakeStore({
    error: '删除未完成，笔记仍保留：索引重建失败；确认知识库索引可用后点击「重试删除清理」',
    message: '删除失败',
    retryDeleteId: 'n1',
  });
  const retryView = renderView(failing.store);
  await userEvent.click(screen.getByRole('button', { name: '重试删除清理' }));
  expect(failing.store.remove).toHaveBeenCalledWith('n1');
  retryView.unmount();
});

test('快捷键 Mod-S 保存、Mod-K 切换命令面板', () => {
  const { store } = fakeStore();
  renderView(store);
  fireEvent.keyDown(window, { key: 's', metaKey: true });
  expect(store.save).toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  expect(palette.toggle).toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'k', metaKey: true, defaultPrevented: true });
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

test('结论证据可回跳笔记，找不到时底部提示且浮窗不收起', async () => {
  const fixture = fakeStore({
    notes: [sample(), sample({ id: 'n2', title: '另一篇' })],
    active: sample(),
  });
  renderView(fixture.store);
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  fireEvent.change(screen.getByLabelText('证据与引用'), { target: { value: '[[另一篇]]' } });
  await userEvent.click(screen.getByTestId('verdict-evidence-note'));
  await waitFor(() => expect(fixture.store.open).toHaveBeenCalledWith('n2'));
  expect(screen.queryByTestId('verdict-review')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  fireEvent.change(screen.getByLabelText('证据与引用'), { target: { value: '[[无]]' } });
  await userEvent.click(screen.getByTestId('verdict-evidence-note'));
  expect(fixture.store.open).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('workspace-toast')).toHaveTextContent('未找到笔记「无」');
  expect(screen.getByTestId('verdict-review')).toBeInTheDocument();
});
