import { createMemoryNoteRepository } from '@adapters';
import { TouchstoneError } from '@kernel';
import type { Note } from '@kernel';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { createWorkspaceStore, noPublishedRecords } from '@services';
import type { DiagnosticsService, RagAdminService } from '@services';
import { createTestServices } from '../../test/services';
import { App } from '../App';

const services = createTestServices();

vi.mock('../editor/MarkdownEditor', () => ({
  default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea
      aria-label="Markdown 正文"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

const clock = { now: () => '2026-12-20T00:00:00.000Z' };
const ids = { next: (prefix: string) => `${prefix}-1` };

function makeStore(repository: Parameters<typeof createWorkspaceStore>[0]['repository']) {
  return createWorkspaceStore({ repository, clock, ids, publishRecords: noPublishedRecords });
}

function sample(overrides: Partial<Note> = {}): Note {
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

function integrityReport(overrides: Record<string, unknown> = {}) {
  return {
    notesInDb: 1,
    filesOnDisk: 1,
    chunksInIndex: 1,
    missingFiles: [],
    unindexedFiles: [],
    staleChunks: [],
    truncated: false,
    ...overrides,
  };
}

test('桌面端启动自检一致时不渲染横幅，浏览器预览不调用自检', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = makeStore(repository);
  await store.load();
  const checkIntegrity = vi.fn(async () => integrityReport());
  const diagnostics = {
    snapshot: vi.fn(),
    rebuildDatabase: vi.fn(),
    exportBundle: vi.fn(),
    checkIntegrity,
  } as unknown as DiagnosticsService;

  const { unmount } = render(
    <App services={services} store={store} diagnostics={diagnostics} desktop />,
  );
  await waitFor(() => expect(checkIntegrity).toHaveBeenCalledTimes(1));
  expect(screen.queryByTestId('integrity-banner')).not.toBeInTheDocument();
  expect(document.querySelector<HTMLElement>('.app-shell')?.style.gridTemplateRows).toBe('');
  unmount();

  checkIntegrity.mockClear();
  render(<App services={services} store={store} diagnostics={diagnostics} />);
  expect(screen.queryByTestId('integrity-banner')).not.toBeInTheDocument();
  expect(checkIntegrity).not.toHaveBeenCalled();
});

test('桌面端启动自检不一致时展示计数并触发重建与打开设置', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = makeStore(repository);
  await store.load();
  const report = integrityReport({
    filesOnDisk: 3,
    chunksInIndex: 2,
    missingFiles: ['library/missing.md'],
    unindexedFiles: ['library/a.md', 'library/b.md'],
    staleChunks: ['chunk-1'],
  });
  const checkIntegrity = vi
    .fn()
    .mockResolvedValueOnce(report)
    .mockResolvedValue(
      integrityReport({
        filesOnDisk: 3,
        chunksInIndex: 1,
        missingFiles: ['library/missing.md'],
        unindexedFiles: ['library/a.md', 'library/b.md'],
      }),
    );
  const rebuildDatabase = vi.fn(async () => ({ notes: 1, versions: 1, skipped: [] }));
  const diagnostics = {
    snapshot: vi.fn(),
    rebuildDatabase,
    exportBundle: vi.fn(),
    checkIntegrity,
  } as unknown as DiagnosticsService;
  const ragAdmin = {
    rebuild: vi.fn(async () => ({ exitCode: 0 })),
    reload: vi.fn(async () => ({ loadedFp: 'fp' })),
  } as unknown as RagAdminService;
  const opened: string[] = [];
  const listener = (event: Event) => opened.push((event as CustomEvent<string>).detail);
  window.addEventListener('touchstone:open-settings', listener);
  try {
    render(
      <App
        services={services}
        store={store}
        diagnostics={diagnostics}
        ragAdmin={ragAdmin}
        desktop
      />,
    );
    const banner = await screen.findByTestId('integrity-banner');
    expect(banner.closest<HTMLElement>('.app-shell')?.style.gridTemplateRows).toContain('auto');
    expect(banner).toHaveTextContent('未入库 2 个');
    expect(banner).toHaveTextContent('文件缺失 1 个');
    expect(banner).toHaveTextContent('过期索引块 1 个');
    expect(banner).toHaveTextContent('设置→诊断与维护→回收站与上一版本');

    await userEvent.click(screen.getByTestId('integrity-rebuild-index'));
    await waitFor(() => expect(ragAdmin.rebuild).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByTestId('integrity-open-maintenance'));
    expect(opened).toContain('diagnostics');
    await userEvent.click(screen.getByTestId('integrity-rebuild-db'));
    await waitFor(() => expect(rebuildDatabase).toHaveBeenCalledTimes(1));
  } finally {
    window.removeEventListener('touchstone:open-settings', listener);
  }
});

test('启动自检请求失败静默忽略，不阻断主界面', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = makeStore(repository);
  await store.load();
  const checkIntegrity = vi.fn(async () => {
    throw new Error('服务不可用');
  });
  const diagnostics = {
    snapshot: vi.fn(),
    rebuildDatabase: vi.fn(),
    exportBundle: vi.fn(),
    checkIntegrity,
  } as unknown as DiagnosticsService;
  render(<App services={services} store={store} diagnostics={diagnostics} desktop />);
  await waitFor(() => expect(checkIntegrity).toHaveBeenCalledTimes(1));
  expect(screen.queryByTestId('integrity-banner')).not.toBeInTheDocument();
  expect(screen.getAllByText('备份策略').length).toBeGreaterThan(0);
});

test('缺少索引服务时不渲染重建索引按钮；重建失败后恢复按钮可点击', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = makeStore(repository);
  await store.load();
  const report = integrityReport({
    missingFiles: ['library/missing.md'],
    unindexedFiles: ['library/a.md'],
    staleChunks: ['chunk-1'],
  });
  const rebuildDatabase = vi.fn(async () => {
    throw new TouchstoneError('FILE_READ_ONLY', '磁盘只读');
  });
  const checkIntegrity = vi.fn(async () => report);
  const diagnostics = {
    snapshot: vi.fn(),
    rebuildDatabase,
    exportBundle: vi.fn(),
    checkIntegrity,
  } as unknown as DiagnosticsService;
  render(<App services={services} store={store} diagnostics={diagnostics} desktop />);
  const banner = await screen.findByTestId('integrity-banner');
  expect(screen.queryByTestId('integrity-rebuild-index')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('integrity-rebuild-db'));
  await waitFor(() => expect(rebuildDatabase).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByTestId('integrity-rebuild-db')).toBeEnabled());
  expect(banner).toBeInTheDocument();
  const alert = await screen.findByTestId('integrity-error');
  expect(alert).toHaveTextContent('FILE_READ_ONLY');
  expect(alert).toHaveTextContent('文件或目录只读');
  expect(banner).toHaveTextContent('未入库 1 个');
});

test('索引重建失败不阻断界面且按钮恢复可用', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = makeStore(repository);
  await store.load();
  const report = integrityReport({
    missingFiles: ['library/missing.md'],
    unindexedFiles: ['library/a.md'],
    staleChunks: ['chunk-1'],
  });
  const ragAdmin = {
    rebuild: vi.fn(async () => {
      throw new TouchstoneError('RAG_PUBLISH_FAILED', '嵌入服务不可用');
    }),
    reload: vi.fn(async () => ({ loadedFp: 'fp' })),
  } as unknown as RagAdminService;
  const diagnostics = {
    snapshot: vi.fn(),
    rebuildDatabase: vi.fn(async () => ({ notes: 1, versions: 1, skipped: [] })),
    exportBundle: vi.fn(),
    checkIntegrity: vi.fn(async () => report),
  } as unknown as DiagnosticsService;
  render(
    <App services={services} store={store} diagnostics={diagnostics} ragAdmin={ragAdmin} desktop />,
  );
  await userEvent.click(await screen.findByTestId('integrity-rebuild-index'));
  await waitFor(() => expect(ragAdmin.rebuild).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.getByTestId('integrity-rebuild-index')).toBeEnabled());
  expect(await screen.findByTestId('integrity-error')).toHaveTextContent('RAG_PUBLISH_FAILED');
});

test('缺失文件横幅可导出诊断包，失败后重试成功并展示路径', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = makeStore(repository);
  await store.load();
  const report = integrityReport({ missingFiles: ['library/missing.md'] });
  const exportBundle = vi
    .fn()
    .mockRejectedValueOnce(new TouchstoneError('INTERNAL', '导出失败'))
    .mockResolvedValueOnce('/tmp/logs/diagnostics-demo.md');
  const diagnostics = {
    snapshot: vi.fn(),
    rebuildDatabase: vi.fn(),
    exportBundle,
    checkIntegrity: vi.fn(async () => report),
  } as unknown as DiagnosticsService;
  render(<App services={services} store={store} diagnostics={diagnostics} desktop />);
  await userEvent.click(await screen.findByTestId('integrity-export-diagnostics'));
  await waitFor(() => expect(exportBundle).toHaveBeenCalledTimes(1));
  const alert = await screen.findByTestId('integrity-error');
  expect(alert).toHaveTextContent('INTERNAL');
  await userEvent.click(screen.getByTestId('error-retry'));
  await waitFor(() => expect(exportBundle).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByTestId('integrity-error')).not.toBeInTheDocument());
  expect(screen.getByText(/诊断包已导出/)).toHaveTextContent('/tmp/logs/diagnostics-demo.md');
});

test('页面隐藏时补写工作区与对话会话', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = makeStore(repository);
  await store.load();
  const saveSpy = vi.spyOn(store, 'save');
  render(<App services={services} store={store} />);
  saveSpy.mockClear();
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
  await waitFor(() => expect(saveSpy).toHaveBeenCalled());
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
});

test('重建索引成功按 rebuild→reload→checkIntegrity 顺序执行并隐藏横幅', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = makeStore(repository);
  await store.load();
  const inconsistent = integrityReport({ staleChunks: ['chunk-1'] });
  const checkIntegrity = vi
    .fn()
    .mockResolvedValueOnce(inconsistent)
    .mockResolvedValueOnce(integrityReport());
  const ragAdmin = {
    rebuild: vi.fn(async () => ({ exitCode: 0 })),
    reload: vi.fn(async () => ({ loadedFp: 'fp-2' })),
  } as unknown as RagAdminService;
  const diagnostics = {
    snapshot: vi.fn(),
    rebuildDatabase: vi.fn(async () => ({ notes: 1, versions: 1, skipped: [] })),
    exportBundle: vi.fn(),
    checkIntegrity,
  } as unknown as DiagnosticsService;
  render(
    <App services={services} store={store} diagnostics={diagnostics} ragAdmin={ragAdmin} desktop />,
  );
  await userEvent.click(await screen.findByTestId('integrity-rebuild-index'));
  await waitFor(() => expect(checkIntegrity).toHaveBeenCalledTimes(2));
  const rebuildOrder = (ragAdmin.rebuild as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0]!;
  const reloadOrder = (ragAdmin.reload as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0]!;
  const checkOrder = checkIntegrity.mock.invocationCallOrder[1]!;
  expect(rebuildOrder).toBeLessThan(reloadOrder);
  expect(reloadOrder).toBeLessThan(checkOrder);
  await waitFor(() => expect(screen.queryByTestId('integrity-banner')).not.toBeInTheDocument());
  expect(screen.queryByTestId('integrity-error')).not.toBeInTheDocument();
});

test('索引重载失败显示错误码并保留计数，可点重试再次执行', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = makeStore(repository);
  await store.load();
  const report = integrityReport({
    missingFiles: ['library/missing.md'],
    staleChunks: ['chunk-1'],
  });
  const ragAdmin = {
    rebuild: vi.fn(async () => ({ exitCode: 0 })),
    reload: vi
      .fn()
      .mockRejectedValueOnce(new TouchstoneError('RAG_PUBLISH_FAILED', '索引重载失败'))
      .mockResolvedValueOnce({ loadedFp: 'fp-3' }),
  } as unknown as RagAdminService;
  const checkIntegrity = vi.fn().mockResolvedValueOnce(report).mockResolvedValueOnce(report);
  const diagnostics = {
    snapshot: vi.fn(),
    rebuildDatabase: vi.fn(async () => ({ notes: 1, versions: 1, skipped: [] })),
    exportBundle: vi.fn(),
    checkIntegrity,
  } as unknown as DiagnosticsService;
  render(
    <App services={services} store={store} diagnostics={diagnostics} ragAdmin={ragAdmin} desktop />,
  );
  await userEvent.click(await screen.findByTestId('integrity-rebuild-index'));
  const alert = await screen.findByTestId('integrity-error');
  expect(alert).toHaveTextContent('RAG_PUBLISH_FAILED');
  expect(alert).toHaveTextContent('发布到知识库失败');
  expect(alert).toHaveTextContent('索引重载失败');
  expect(screen.getByTestId('integrity-summary')).toHaveTextContent('过期索引块 1 个');
  await userEvent.click(screen.getByTestId('error-retry'));
  await waitFor(() => expect(ragAdmin.reload).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByTestId('integrity-error')).not.toBeInTheDocument());
});

test('重建数据库失败后重试成功会清空错误并刷新计数隐藏横幅', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = makeStore(repository);
  await store.load();
  const report = integrityReport({ unindexedFiles: ['library/a.md'] });
  const rebuildDatabase = vi
    .fn()
    .mockRejectedValueOnce(new TouchstoneError('DISK_FULL', '磁盘已满'))
    .mockResolvedValueOnce({ notes: 1, versions: 1, skipped: [] });
  const checkIntegrity = vi
    .fn()
    .mockResolvedValueOnce(report)
    .mockResolvedValueOnce(integrityReport());
  const diagnostics = {
    snapshot: vi.fn(),
    rebuildDatabase,
    exportBundle: vi.fn(),
    checkIntegrity,
  } as unknown as DiagnosticsService;
  render(<App services={services} store={store} diagnostics={diagnostics} desktop />);
  await userEvent.click(await screen.findByTestId('integrity-rebuild-db'));
  expect(await screen.findByTestId('integrity-error')).toHaveTextContent('DISK_FULL');
  expect(screen.getByTestId('integrity-summary')).toHaveTextContent('未入库 1 个');
  await userEvent.click(screen.getByTestId('error-retry'));
  await waitFor(() => expect(rebuildDatabase).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByTestId('integrity-banner')).not.toBeInTheDocument());
  expect(screen.queryByTestId('integrity-error')).not.toBeInTheDocument();
  expect(document.querySelector<HTMLElement>('.app-shell')?.style.gridTemplateRows).toBe('');
});
