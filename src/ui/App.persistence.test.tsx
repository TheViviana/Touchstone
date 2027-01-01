import { createMemoryNoteRepository } from '@adapters';
import type { Note } from '@kernel';
import { createWorkspaceStore, noPublishedRecords } from '@services';
import type { StagingService } from '@services';
import { act, render, screen, waitFor } from '@testing-library/react';
import { openSettingsDetail } from '../test/settings-ui';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { createTestServices } from '../test/services';
import { App } from './App';

const services = createTestServices();

vi.mock('./editor/MarkdownEditor', () => ({
  default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea
      aria-label="Markdown 正文"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

const clock = { now: () => '2026-12-20T00:00:00.000Z' };

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'n1',
    title: '备份策略',
    status: 'draft',
    verdict: 'open',
    tags: ['备份'],
    source: { kind: 'manual', path: '', sha256: '', importedAt: clock.now() },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '| 项目 | 频率 |\n| --- | --- |\n| 全量 | 每周 |',
    ...overrides,
  };
}

function makeStore(repository: Parameters<typeof createWorkspaceStore>[0]['repository']) {
  return createWorkspaceStore({
    repository,
    clock,
    ids: { next: (prefix: string) => `${prefix}-1` },
    publishRecords: noPublishedRecords,
  });
}

/** 通过闸门的覆盖报告：调用方只关心「进入审核」按钮可用。 */
function passReport(noteId: string) {
  const counts = {
    chars: 10,
    headings: 0,
    links: 0,
    images: 0,
    tables: 1,
    tableRows: 0,
    tableCells: 0,
    footnotes: 0,
  };
  return {
    noteId,
    mode: 'fidelity' as const,
    origin: 'import' as const,
    source: counts,
    output: counts,
    ratios: {
      chars: 1,
      headings: 1,
      links: 1,
      images: 1,
      tables: 1,
      tableRows: 1,
      tableCells: 1,
      footnotes: 1,
    },
    unmeasured: [],
    acknowledged: [],
    limitations: [],
    removedBlocks: [],
    warnings: [],
    verdict: 'pass' as const,
  };
}

function stagingStub(overrides: Partial<StagingService>): StagingService {
  return {
    import: async () => [],
    list: async () => [],
    review: async () => {
      throw new Error('未使用');
    },
    clean: async () => {
      throw new Error('未使用');
    },
    confirmBlock: async () => {
      throw new Error('未使用');
    },
    restoreBlock: async () => {
      throw new Error('未使用');
    },
    acknowledge: async () => {
      throw new Error('未使用');
    },
    remeasure: async () => {
      throw new Error('未使用');
    },
    retransform: async () => {
      throw new Error('未使用');
    },
    originalText: async () => null,
    discard: async () => {
      throw new Error('未使用');
    },
    enterReview: async () => {
      throw new Error('未使用');
    },
    ...overrides,
  };
}

test('页面隐藏或关闭前补一次落盘：对话历史与未保存正文都立即写盘', async () => {
  window.location.hash = '#/workspace';
  const repository = createMemoryNoteRepository([note()], clock);
  const store = makeStore(repository);
  await store.load();
  await store.open('n1');
  store.updateBody('关窗前未保存的正文');
  const saveNote = vi.spyOn(store, 'save');
  let savedHistory: string | null = null;
  const chatHistory = {
    load: async () => null,
    save: async (text: string) => {
      savedHistory = text;
    },
  };

  render(<App services={services} store={store} chatHistory={chatHistory} />);

  // 设置里清空对话历史会提交一次会话改动，只排了去抖写盘，此刻还没落盘。
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('diagnostics');
  await userEvent.click(screen.getByTestId('general-clear-chats'));
  await userEvent.click(screen.getByTestId('general-clear-chats'));
  expect(savedHistory).toBeNull();

  act(() => {
    window.dispatchEvent(new Event('pagehide'));
  });

  await waitFor(() => expect(savedHistory).not.toBeNull());
  expect(saveNote).toHaveBeenCalled();
  expect((await repository.read('n1')).body).toBe('关窗前未保存的正文');

  // 切到后台同样要补写（macOS 关窗不一定触发 pagehide）。
  saveNote.mockClear();
  store.updateBody('切后台前的正文');
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(saveNote).toHaveBeenCalled();
  delete (document as { visibilityState?: string }).visibilityState;
});

test('待审核晋升后同步磁盘版本，紧随其后的保存不会被误判为外部修改', async () => {
  window.location.hash = '#/workspace';
  const repository = createMemoryNoteRepository([note()], clock);
  const store = makeStore(repository);
  await store.load();
  await store.open('n1');
  const staging = stagingStub({
    list: async () => [{ note: note(), report: passReport('n1') }],
    enterReview: async (id) => {
      const current = await repository.read(id);
      const promoted = { ...current, status: 'reviewed' as const };
      await repository.write(promoted);
      return promoted;
    },
  });

  render(<App services={services} store={store} staging={staging} />);
  await userEvent.click(await screen.findByRole('button', { name: /待审核/ }));
  await userEvent.click(await screen.findByRole('button', { name: '进入审核' }));

  // 晋升改写了磁盘状态位：当前笔记必须跟着同步，否则保存会拿旧哈希去比对而误判冲突。
  await waitFor(() => expect(store.getSnapshot().active?.status).toBe('reviewed'));
  store.updateBody('晋升后继续编辑');
  await expect(store.save()).resolves.toBe(true);
  expect(store.getSnapshot().conflict).toBe(false);
});
