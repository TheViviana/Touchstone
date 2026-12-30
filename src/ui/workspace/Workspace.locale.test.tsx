import type { Note } from '@kernel';
import type { WorkspaceSnapshot, WorkspaceStore } from '@services';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { NoteList } from '../notes/NoteList';
import { statusLabel, verdictLabel } from '../workspace-meta';
import { useWorkspaceModel } from './useWorkspaceModel';

const autosaveState = { status: 'idle' as 'idle' | 'saving' | 'error' };
vi.mock('../editor/useAutosave', () => ({
  autosaveSignature: (note: { title: string; body: string; status: string; verdict: string }) =>
    JSON.stringify([note.title, note.body, note.status, note.verdict]),
  useAutosave: () => ({ status: autosaveState.status, saveNow: vi.fn(async () => true) }),
}));

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'n1',
    title: 'Draft note',
    status: 'draft',
    verdict: 'open',
    tags: [],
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
    body: '',
    ...overrides,
  };
}

function baseSnapshot(overrides: Partial<WorkspaceSnapshot> = {}): WorkspaceSnapshot {
  return {
    status: 'ready',
    notes: [],
    active: null,
    query: '',
    dirty: false,
    conflict: false,
    message: '',
    error: null,
    retryDeleteId: null,
    issues: [],
    ...overrides,
  };
}

function probeStore(snapshot: WorkspaceSnapshot): WorkspaceStore {
  return {
    subscribe: () => () => undefined,
    getSnapshot: () => snapshot,
    save: async () => true,
  } as unknown as WorkspaceStore;
}

function MetaProbe({ store }: { store: WorkspaceStore }) {
  const { metaText } = useWorkspaceModel({
    store,
    tagFilter: null,
    viewMode: 'edit',
    onNotice: () => undefined,
    onTranslationStarted: () => undefined,
  });
  return <span data-testid="meta">{metaText}</span>;
}

afterEach(() => {
  autosaveState.status = 'idle';
  window.localStorage.clear();
  delete document.documentElement.dataset.locale;
  document.documentElement.lang = '';
});

test('英文 NoteList：空态、按钮、搜索与筛选 aria 均为英文', async () => {
  const services = createTestServices();
  services.locale.set('en');
  const onCreate = vi.fn();
  renderWithServices(
    <NoteList
      notes={[]}
      activeId={null}
      query=""
      issues={[]}
      tags={[]}
      tagFilter={null}
      status="ready"
      stats={{ notes: 0, tags: 0, verified: 0, open: 0 }}
      hidden={false}
      onOpen={vi.fn()}
      onCreate={onCreate}
      onQuery={vi.fn()}
      onTag={vi.fn()}
    />,
    services,
  );

  expect(screen.getByRole('heading', { name: 'Knowledge base' })).toBeInTheDocument();
  expect(screen.getByLabelText('Search notes')).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Search titles, content, or tags')).toBeInTheDocument();
  expect(screen.getByText('No notes yet. Click "New" to get started.')).toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'Filter by verdict' })).toBeInTheDocument();
  expect(screen.getByTestId('verdict-filter-all')).toHaveTextContent('All');
  expect(screen.getByTestId('verdict-filter-open')).toHaveTextContent('To verify');
  expect(screen.getByTestId('stat-notes')).toHaveTextContent('Notes');
  expect(screen.getByTestId('stat-tags')).toHaveTextContent('Tags');

  await userEvent.click(screen.getByRole('button', { name: 'New' }));
  expect(onCreate).toHaveBeenCalled();
});

test('NoteList 空态在英文下提示无匹配结果', () => {
  const services = createTestServices();
  services.locale.set('en');
  renderWithServices(
    <NoteList
      notes={[]}
      activeId={null}
      query="nomatch"
      issues={[]}
      tags={[]}
      tagFilter={null}
      status="ready"
      stats={{ notes: 1, tags: 0, verified: 0, open: 1 }}
      hidden={false}
      onOpen={vi.fn()}
      onCreate={vi.fn()}
      onQuery={vi.fn()}
      onTag={vi.fn()}
    />,
    services,
  );
  expect(screen.getByText('No matching notes.')).toBeInTheDocument();
});

test('切换 English 后 NoteList 状态标签从简体变为 Draft/Published', () => {
  const services = createTestServices();
  renderWithServices(
    <NoteList
      notes={[
        note({ id: 'n1', title: '待写笔记', status: 'draft', verdict: 'open' }),
        note({ id: 'n2', title: '已发笔记', status: 'published', verdict: 'supported' }),
      ]}
      activeId={null}
      query=""
      issues={[]}
      tags={[]}
      tagFilter={null}
      status="ready"
      stats={{ notes: 2, tags: 0, verified: 1, open: 1 }}
      hidden={false}
      onOpen={vi.fn()}
      onCreate={vi.fn()}
      onQuery={vi.fn()}
      onTag={vi.fn()}
    />,
    services,
  );

  const rows = screen.getAllByTestId('note-row');
  expect(rows[0]).toHaveTextContent('草稿 · 待验证');
  expect(rows[1]).toHaveTextContent('已发布 · 支持');
  expect(document.documentElement.lang).toBe('zh-CN');

  act(() => services.locale.set('en'));

  const englishRows = screen.getAllByTestId('note-row');
  expect(englishRows[0]).toHaveTextContent('Draft · To verify');
  expect(englishRows[1]).toHaveTextContent('Published · Supported');
  expect(document.documentElement.lang).toBe('en');
  expect(document.documentElement.dataset.locale).toBe('en');
});

test('英文自动保存提示覆盖保存中、失败、未保存与已保存', () => {
  const services = createTestServices();
  services.locale.set('en');

  autosaveState.status = 'saving';
  const saving = renderWithServices(<MetaProbe store={probeStore(baseSnapshot())} />, services);
  expect(screen.getByTestId('meta')).toHaveTextContent('Saving…');
  saving.unmount();

  autosaveState.status = 'error';
  const error = renderWithServices(<MetaProbe store={probeStore(baseSnapshot())} />, services);
  expect(screen.getByTestId('meta')).toHaveTextContent('Autosave failed');
  error.unmount();

  autosaveState.status = 'idle';
  const dirty = renderWithServices(
    <MetaProbe store={probeStore(baseSnapshot({ dirty: true, message: '已保存' }))} />,
    services,
  );
  expect(screen.getByTestId('meta')).toHaveTextContent('Unsaved · will autosave');
  dirty.unmount();

  renderWithServices(<MetaProbe store={probeStore(baseSnapshot())} />, services);
  expect(screen.getByTestId('meta')).toHaveTextContent('Saved');
});

test('workspace-meta 三语 helper：状态与结论在简体、繁体、英文下取值一致', () => {
  expect(statusLabel('draft', 'zh-Hans')).toBe('草稿');
  expect(statusLabel('draft', 'zh-Hant')).toBe('草稿');
  expect(statusLabel('draft', 'en')).toBe('Draft');
  expect(statusLabel('published', 'zh-Hant')).toBe('已發布');
  expect(statusLabel('published', 'en')).toBe('Published');
  expect(statusLabel('weird', 'en')).toBe('weird');
  expect(verdictLabel('supported', 'en')).toBe('Supported');
  expect(verdictLabel('refuted', 'zh-Hant')).toBe('證偽');
  expect(verdictLabel('open', 'en')).toBe('To verify');
});
