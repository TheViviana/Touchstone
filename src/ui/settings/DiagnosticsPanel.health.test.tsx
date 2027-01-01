import type { DiagnosticsService, RagAdminService, UpdaterService } from '@services';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { DiagnosticsPanel } from './DiagnosticsPanel';

const services = createTestServices();
const render = (ui: ReactElement) => renderWithServices(ui, services);

const CHECKED_AT = '2026-12-27T10:00:00+08:00';

function consistentIntegrity() {
  return {
    notesInDb: 1,
    filesOnDisk: 1,
    chunksInIndex: 1,
    missingFiles: [],
    unindexedFiles: [],
    staleChunks: [],
    truncated: false,
  };
}

function healthyDiagnostics(overrides: Partial<DiagnosticsService> = {}): DiagnosticsService {
  return {
    snapshot: vi.fn(async () => ({
      services: [{ id: 'llm' as const, name: 'oMLX', status: 'ok' as const, detail: '可用' }],
      index: { chunks: 1, drift: false, detail: '索引一致（1 块）' },
      workspacePath: '/tmp/ws',
      logsPath: '/tmp/ws/.touchstone/jobs',
      modules: [],
      checkedAt: CHECKED_AT,
    })),
    rebuildDatabase: vi.fn(async () => ({ notes: 0, versions: 0, skipped: [] })),
    exportBundle: vi.fn(async () => '/tmp/logs/diagnostics.md'),
    checkIntegrity: vi.fn(async () => consistentIntegrity()),
    listDbBackups: vi.fn(async () => [
      {
        name: 'state-20261227-090000.db',
        kind: 'state',
        size: 1,
        modifiedAt: '2026-12-27T09:00:00+08:00',
      },
    ]),
    recoveryNotice: vi.fn(async () => null),
    ...overrides,
  };
}

function fakeUpdater(info: { available: boolean; rolledBackTo?: string | null }) {
  return {
    currentVersion: vi.fn(async () => '0.5.0'),
    check: vi.fn(async () => null),
    checkOnStartup: vi.fn(async () => null),
    download: vi.fn(async () => info),
    install: vi.fn(async () => undefined),
    markReady: vi.fn(async () => undefined),
    rollbackInfo: vi.fn(async () => info),
    rollback: vi.fn(async () => undefined),
  } as unknown as UpdaterService;
}

afterEach(() => {
  vi.restoreAllMocks();
});

test('首次加载并行取数并在顶部展示体检总览，全部正常时无动作按钮', async () => {
  const diagnostics = healthyDiagnostics();
  render(
    <DiagnosticsPanel diagnostics={diagnostics} updater={fakeUpdater({ available: false })} />,
  );

  expect(await screen.findByTestId('health-overview')).toBeInTheDocument();
  expect(screen.getByTestId('health-overall')).toHaveTextContent('整体正常');
  expect(screen.getByTestId('health-item-consistency')).toHaveAttribute('data-status', 'ok');
  expect(screen.getByTestId('health-item-recovery')).toHaveAttribute('data-status', 'ok');
  expect(screen.getByTestId('health-item-backups')).toHaveAttribute('data-status', 'ok');
  expect(screen.getByTestId('health-item-index')).toHaveAttribute('data-status', 'ok');
  expect(screen.getByTestId('health-item-services')).toHaveAttribute('data-status', 'ok');
  expect(screen.getByTestId('health-item-update')).toHaveAttribute('data-status', 'ok');
  expect(screen.queryByTestId('health-action-consistency')).not.toBeInTheDocument();
  expect(diagnostics.checkIntegrity).toHaveBeenCalledTimes(1);
  expect(diagnostics.listDbBackups).toHaveBeenCalledTimes(1);
  expect(diagnostics.recoveryNotice).toHaveBeenCalledTimes(1);
});

test('体检总览各动作：重新检测、运行完整性检查、导出诊断包、滚动到备份与更新', async () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  const checkIntegrity = vi
    .fn()
    .mockRejectedValueOnce(new Error('数据库被占用'))
    .mockResolvedValueOnce(consistentIntegrity());
  const diagnostics = healthyDiagnostics({
    checkIntegrity,
    listDbBackups: vi.fn(async () => []),
    recoveryNotice: vi.fn(async () => ({
      quarantinedFile: 'corrupt-1.db',
      rebuiltNotes: 1,
      rebuiltVersions: 1,
      recoveredAt: '2026-12-27 09:00:00',
    })),
    snapshot: vi.fn(async () => ({
      services: [{ id: 'llm' as const, name: 'oMLX', status: 'warn' as const, detail: '不可用' }],
      index: { chunks: 0, drift: true, detail: '有漂移' },
      workspacePath: '/tmp/ws',
      logsPath: '/tmp/ws/.touchstone/jobs',
      modules: [],
      checkedAt: CHECKED_AT,
    })),
  });
  render(<DiagnosticsPanel diagnostics={diagnostics} updater={fakeUpdater({ available: true })} />);

  expect(await screen.findByTestId('health-item-consistency')).toHaveAttribute(
    'data-status',
    'fail',
  );
  expect(screen.getByTestId('health-item-services')).toHaveTextContent('不可用：oMLX');
  expect(screen.getByTestId('health-item-backups')).toHaveTextContent('还没有数据库备份');
  expect(screen.getByTestId('health-item-update')).toHaveTextContent('存在上一版备份可回滚');

  // 没有 ragAdmin 时不渲染死按钮。
  expect(screen.queryByTestId('health-action-index')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('health-action-consistency'));
  await waitFor(() => expect(checkIntegrity).toHaveBeenCalledTimes(2));
  expect(await screen.findByTestId('integrity-clean')).toBeInTheDocument();
  expect(screen.queryByTestId('integrity-error')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('health-action-recovery'));
  expect(await screen.findByTestId('export-path')).toHaveTextContent('/tmp/logs/diagnostics.md');

  await userEvent.click(screen.getByTestId('health-action-update'));
  expect(scroll).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByTestId('health-action-backups'));
  expect(await screen.findByTestId('db-backups-card')).toBeInTheDocument();
  await waitFor(() => expect(scroll).toHaveBeenCalledTimes(2));
  expect(diagnostics.snapshot).toHaveBeenCalledTimes(1);
});

test('注入 ragAdmin 时可在体检总览重建索引并刷新，失败展示带帮助的错误横幅', async () => {
  const snapshot = vi
    .fn()
    .mockResolvedValueOnce({
      services: [],
      index: { chunks: 0, drift: true, detail: '有漂移' },
      workspacePath: '/tmp/ws',
      logsPath: '/tmp/ws/.touchstone/jobs',
      modules: [],
      checkedAt: CHECKED_AT,
    })
    .mockResolvedValue({
      services: [],
      index: { chunks: 3, drift: false, detail: '索引一致（3 块）' },
      workspacePath: '/tmp/ws',
      logsPath: '/tmp/ws/.touchstone/jobs',
      modules: [],
      checkedAt: CHECKED_AT,
    });
  const ragAdmin = {
    rebuild: vi.fn(async () => ({ exitCode: 0, docs: 1, chunks: 3, dim: 4 })),
    reload: vi.fn(async () => ({ loadedFp: 'fp-1' })),
  } as unknown as RagAdminService;
  const render1 = render(
    <DiagnosticsPanel diagnostics={healthyDiagnostics({ snapshot })} ragAdmin={ragAdmin} />,
  );
  await userEvent.click(await screen.findByTestId('health-action-index'));
  expect(await screen.findByTestId('rag-index-message')).toHaveTextContent(
    '索引已重建并重载（3 块）',
  );
  expect(ragAdmin.rebuild).toHaveBeenCalledTimes(1);
  expect(ragAdmin.reload).toHaveBeenCalledTimes(1);
  await waitFor(() =>
    expect(screen.getByTestId('health-item-index')).toHaveAttribute('data-status', 'ok'),
  );
  render1.unmount();

  const failingRag = {
    rebuild: vi.fn(async () => {
      throw Object.assign(new Error('手指 /Users/alice/tools/rebuild.py 不存在'), {
        code: 'FILE_NOT_FOUND',
      });
    }),
    reload: vi.fn(async () => ({ loadedFp: 'fp-1' })),
  } as unknown as RagAdminService;
  const onOpenExternal = vi.fn();
  render(
    <DiagnosticsPanel
      diagnostics={healthyDiagnostics({
        snapshot: vi.fn(async () => ({
          services: [],
          index: { chunks: 0, drift: true, detail: '有漂移' },
          workspacePath: '/tmp/ws',
          logsPath: '/tmp/ws/.touchstone/jobs',
          modules: [],
          checkedAt: CHECKED_AT,
        })),
      })}
      ragAdmin={failingRag}
      onOpenExternal={onOpenExternal}
    />,
  );
  await userEvent.click(await screen.findByTestId('health-action-index'));
  const alert = await screen.findByTestId('rag-index-error');
  expect(alert).toHaveTextContent('FILE_NOT_FOUND');
  expect(alert).toHaveTextContent('文件不存在');
  expect(alert).toHaveTextContent('<home>/tools/rebuild.py');
  expect(alert).not.toHaveTextContent('/Users/alice');
  await userEvent.click(screen.getByTestId('error-help'));
  expect(onOpenExternal).toHaveBeenCalledWith(
    expect.stringContaining('docs/10-TROUBLESHOOTING.md#文件与工作区'),
  );
});

test('备份、损坏恢复与更新状态读取失败时按规则展示 fail 或 warn，不阻断页面', async () => {
  const boom = () => Object.assign(new Error('读取失败'), { code: 'INTERNAL' });
  const diagnostics = healthyDiagnostics({
    listDbBackups: vi.fn(async () => {
      throw boom();
    }),
    recoveryNotice: vi.fn(async () => {
      throw boom();
    }),
  });
  const updater = fakeUpdater({ available: false });
  updater.rollbackInfo = vi.fn(async () => {
    throw boom();
  });
  render(<DiagnosticsPanel diagnostics={diagnostics} updater={updater} />);

  expect(await screen.findByTestId('health-item-backups')).toHaveAttribute('data-status', 'fail');
  expect(screen.getByTestId('health-item-backups')).toHaveTextContent('无法读取数据库备份列表');
  expect(screen.getByTestId('health-item-recovery')).toHaveAttribute('data-status', 'fail');
  expect(screen.getByTestId('health-item-recovery')).toHaveTextContent('无法读取损坏恢复状态');
  expect(screen.getByTestId('health-item-update')).toHaveAttribute('data-status', 'warn');
  expect(screen.getByTestId('health-item-update')).toHaveTextContent('无法读取更新与回滚状态');
  expect(screen.getByTestId('health-overall')).toHaveTextContent('需要处理');
});

test('不支持完整性检查时不自动调用也不渲染运行完整性检查按钮；索引未知时重新检测可刷新', async () => {
  const checkIntegrity = vi.fn(async () => consistentIntegrity());
  const snapshot = vi.fn(async () => ({
    services: [],
    index: { chunks: null, drift: null, detail: '未知' },
    workspacePath: '/tmp/ws',
    logsPath: '/tmp/ws/.touchstone/jobs',
    modules: [],
    checkedAt: CHECKED_AT,
  }));
  const diagnostics = healthyDiagnostics({
    supportsIntegrity: false,
    checkIntegrity,
    snapshot,
  });
  render(<DiagnosticsPanel diagnostics={diagnostics} />);
  expect(await screen.findByTestId('health-item-consistency')).toHaveTextContent('还没做过体检');
  expect(screen.queryByTestId('health-action-consistency')).not.toBeInTheDocument();
  expect(checkIntegrity).not.toHaveBeenCalled();
  expect(screen.getByTestId('health-item-index')).toHaveTextContent('索引状态未知');
  await userEvent.click(screen.getByTestId('health-action-index'));
  await waitFor(() => expect(snapshot).toHaveBeenCalledTimes(2));
});
