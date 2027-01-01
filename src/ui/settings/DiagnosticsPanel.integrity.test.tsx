import type { DiagnosticsService } from '@services';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { DiagnosticsPanel } from './DiagnosticsPanel';

const services = createTestServices();
const render = (ui: ReactElement) => renderWithServices(ui, services);

function integrityDiagnostics(overrides: Partial<DiagnosticsService> = {}): DiagnosticsService {
  return {
    snapshot: vi.fn(async () => ({
      services: [],
      index: { chunks: 0, drift: false, detail: '空索引' },
      workspacePath: '/tmp/ws',
      logsPath: '/tmp/ws/.touchstone/jobs',
      modules: [],
      checkedAt: '2026-12-26T12:00:00+08:00',
    })),
    rebuildDatabase: vi.fn(async () => ({ notes: 0, versions: 0, skipped: [] })),
    exportBundle: vi.fn(async () => '/tmp/logs/diagnostics-demo.md'),
    checkIntegrity: vi.fn(async () => ({
      notesInDb: 2,
      filesOnDisk: 2,
      chunksInIndex: 2,
      missingFiles: [],
      unindexedFiles: [],
      staleChunks: [],
      truncated: false,
    })),
    ...overrides,
  };
}

test('回收站小节列出备份并在恢复成功后刷新列表并提示路径', async () => {
  const listTrash = vi
    .fn()
    .mockResolvedValueOnce([
      {
        id: '20261226T010203004-aaaaaaaa',
        originalPath: 'library/old.md',
        savedAt: '2026-12-26 01:02:03',
      },
    ])
    .mockResolvedValueOnce([]);
  const restoreTrash = vi.fn(async () => ({ path: 'library/old.md' }));
  render(<DiagnosticsPanel diagnostics={integrityDiagnostics({ listTrash, restoreTrash })} />);
  await userEvent.click(screen.getByTestId('diagnostics-tab-data'));
  expect(await screen.findByTestId('trash-list')).toHaveTextContent('library/old.md');
  expect(screen.getByTestId('trash-list')).toHaveTextContent('2026-12-26 01:02:03');
  await userEvent.click(screen.getByTestId('trash-restore-20261226T010203004-aaaaaaaa'));
  expect(await screen.findByTestId('trash-message')).toHaveTextContent('已恢复到 library/old.md');
  expect(restoreTrash).toHaveBeenCalledWith('20261226T010203004-aaaaaaaa');
  expect(listTrash).toHaveBeenCalledTimes(2);
});

test('回收站恢复失败展示统一错误横幅与错误码', async () => {
  const listTrash = vi.fn(async () => [
    { id: 'bad-id', originalPath: 'library/x.md', savedAt: '2026-12-26 01:02:03' },
  ]);
  const restoreTrash = vi.fn(async () => {
    throw Object.assign(new Error('只读'), { code: 'FILE_READ_ONLY', retryable: false });
  });
  render(<DiagnosticsPanel diagnostics={integrityDiagnostics({ listTrash, restoreTrash })} />);
  await userEvent.click(screen.getByTestId('diagnostics-tab-data'));
  await userEvent.click(await screen.findByTestId('trash-restore-bad-id'));
  const alert = await screen.findByTestId('trash-error');
  expect(alert).toHaveTextContent('FILE_READ_ONLY');
  expect(alert).toHaveTextContent('文件或目录只读');
  expect(alert).toHaveTextContent('只读');
});

test('回收站列表失败展示错误横幅，缺少恢复端口时点击恢复无副作用', async () => {
  const listTrash = vi.fn(async () => {
    throw Object.assign(new Error('读取失败'), { code: 'INTERNAL', retryable: true });
  });
  render(<DiagnosticsPanel diagnostics={integrityDiagnostics({ listTrash })} />);
  await userEvent.click(screen.getByTestId('diagnostics-tab-data'));
  const alert = await screen.findByTestId('trash-error');
  expect(alert).toHaveTextContent('INTERNAL');
  expect(alert).toHaveTextContent('内部错误，请稍后重试');
  expect(alert).toHaveTextContent('读取失败');

  const listOk = vi.fn(async () => [
    { id: 'id-1', originalPath: 'library/a.md', savedAt: '2026-12-26 00:00:00' },
  ]);
  render(<DiagnosticsPanel diagnostics={integrityDiagnostics({ listTrash: listOk })} />);
  await userEvent.click(screen.getAllByTestId('diagnostics-tab-data')[1]!);
  const restoreButtons = await screen.findAllByText('恢复');
  expect(restoreButtons.length).toBeGreaterThan(0);
  await userEvent.click(restoreButtons[0]!);
  expect(screen.queryByTestId('trash-message')).not.toBeInTheDocument();
});

test('诊断页数据库备份区块可列出备份并恢复 state 备份', async () => {
  const listDbBackups = vi.fn(async () => [
    {
      name: 'state-20261227-100000.db',
      kind: 'state',
      size: 2048,
      modifiedAt: '2026-12-27 10:00:00',
    },
    {
      name: 'corrupt-20261227T090000000Z.db',
      kind: 'corrupt',
      size: 10,
      modifiedAt: '2026-12-27 09:00:00',
    },
  ]);
  const restoreDbBackup = vi.fn(async (name: string) => ({
    restored: name,
    backupBefore: 'state-20261227-110000.db',
  }));
  render(
    <DiagnosticsPanel
      diagnostics={integrityDiagnostics({
        listDbBackups,
        restoreDbBackup,
        recoveryNotice: vi.fn(async () => null),
      })}
    />,
  );
  await userEvent.click(screen.getByTestId('diagnostics-tab-data'));
  expect(await screen.findByTestId('db-backup-list')).toHaveTextContent('state-20261227-100000.db');
  expect(screen.getByTestId('db-backup-list')).toHaveTextContent('corrupt-20261227T090000000Z.db');
  await userEvent.click(screen.getByTestId('db-backup-restore-state-20261227-100000.db'));
  await userEvent.click(screen.getByTestId('db-backup-restore-state-20261227-100000.db'));
  expect(await screen.findByTestId('db-backup-message')).toHaveTextContent('请重启应用生效');
  expect(restoreDbBackup).toHaveBeenCalledWith('state-20261227-100000.db');
});

test('检查完整性展示三类计数与一致状态', async () => {
  const checkIntegrity = vi.fn(async () => ({
    notesInDb: 2,
    filesOnDisk: 2,
    chunksInIndex: 3,
    missingFiles: [],
    unindexedFiles: [],
    staleChunks: [],
    truncated: false,
  }));
  render(<DiagnosticsPanel diagnostics={integrityDiagnostics({ checkIntegrity })} />);
  expect(await screen.findByTestId('integrity-report')).toHaveTextContent(
    '数据库 2 篇 · 磁盘 2 篇 · 索引 3 篇',
  );
  expect(screen.getByTestId('integrity-clean')).toHaveTextContent('未发现不一致');
  expect(checkIntegrity).toHaveBeenCalledTimes(1);
});

test('检查完整性失败时展示错误信息', async () => {
  const diagnostics = integrityDiagnostics({
    checkIntegrity: vi.fn(async () => {
      throw new Error('数据库被占用');
    }),
  });
  render(<DiagnosticsPanel diagnostics={diagnostics} />);
  const alert = await screen.findByTestId('integrity-error');
  expect(alert).toHaveTextContent('检查失败');
  expect(alert).toHaveTextContent('数据库被占用');
  expect(screen.queryByTestId('integrity-report')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('check-integrity'));
  await waitFor(() => expect(diagnostics.checkIntegrity).toHaveBeenCalledTimes(2));
  expect(await screen.findByTestId('integrity-error')).toHaveTextContent('数据库被占用');
});

test('检查完整性截断时只列前十项并提示截断', async () => {
  const missingFiles = Array.from({ length: 12 }, (_, index) => `library/missing-${index}.md`);
  const diagnostics = integrityDiagnostics({
    checkIntegrity: vi.fn(async () => ({
      notesInDb: 14,
      filesOnDisk: 3,
      chunksInIndex: 4,
      missingFiles,
      unindexedFiles: ['library/new.md'],
      staleChunks: ['stale-chunk-1'],
      truncated: true,
    })),
  });
  render(<DiagnosticsPanel diagnostics={diagnostics} />);
  const report = await screen.findByTestId('integrity-report');
  expect(report).toHaveTextContent('数据库 14 篇 · 磁盘 3 篇 · 索引 4 篇');
  expect(screen.getByTestId('integrity-missing').querySelectorAll('li')).toHaveLength(10);
  expect(screen.getByTestId('integrity-missing')).not.toHaveTextContent('missing-11.md');
  expect(screen.getByTestId('integrity-unindexed')).toHaveTextContent('library/new.md');
  expect(screen.getByTestId('integrity-stale')).toHaveTextContent('stale-chunk-1');
  expect(screen.getByTestId('integrity-truncated')).toHaveTextContent(
    '清单已截断，每类最多显示 10 条。',
  );
});

test('检查完整性仅展示过期块时不出现一致提示与其他清单', async () => {
  const diagnostics = integrityDiagnostics({
    checkIntegrity: vi.fn(async () => ({
      notesInDb: 1,
      filesOnDisk: 1,
      chunksInIndex: 2,
      missingFiles: [],
      unindexedFiles: [],
      staleChunks: ['chunk-gone'],
      truncated: false,
    })),
  });
  render(<DiagnosticsPanel diagnostics={diagnostics} />);
  expect(await screen.findByTestId('integrity-stale')).toHaveTextContent('chunk-gone');
  expect(screen.queryByTestId('integrity-clean')).not.toBeInTheDocument();
  expect(screen.queryByTestId('integrity-missing')).not.toBeInTheDocument();
  expect(screen.queryByTestId('integrity-unindexed')).not.toBeInTheDocument();
  expect(screen.queryByTestId('integrity-truncated')).not.toBeInTheDocument();
});

test('检查完整性失败后再次成功会清掉上一次错误', async () => {
  const checkIntegrity = vi
    .fn()
    .mockRejectedValueOnce(new Error('数据库被占用'))
    .mockResolvedValueOnce({
      notesInDb: 0,
      filesOnDisk: 0,
      chunksInIndex: 0,
      missingFiles: [],
      unindexedFiles: [],
      staleChunks: [],
      truncated: false,
    });
  const diagnostics = integrityDiagnostics({ checkIntegrity });
  render(<DiagnosticsPanel diagnostics={diagnostics} />);
  expect(await screen.findByTestId('integrity-error')).toHaveTextContent('数据库被占用');
  await userEvent.click(screen.getByTestId('check-integrity'));
  expect(await screen.findByTestId('integrity-clean')).toBeInTheDocument();
  expect(screen.queryByTestId('integrity-error')).not.toBeInTheDocument();
  expect(checkIntegrity).toHaveBeenCalledTimes(2);
});

test('回收站 STATE_INVALID 静默为空，刷新按钮可重新读取列表', async () => {
  const listTrash = vi
    .fn()
    .mockRejectedValueOnce(Object.assign(new Error('不支持'), { code: 'STATE_INVALID' }))
    .mockResolvedValueOnce([
      { id: 'id-2', originalPath: 'library/b.md', savedAt: '2026-12-26 02:03:04' },
    ]);
  render(
    <DiagnosticsPanel diagnostics={integrityDiagnostics({ listTrash, restoreTrash: vi.fn() })} />,
  );
  await userEvent.click(screen.getByTestId('diagnostics-tab-data'));
  expect(await screen.findByTestId('trash-empty')).toBeInTheDocument();
  expect(screen.queryByTestId('trash-error')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('trash-refresh'));
  expect(await screen.findByTestId('trash-list')).toHaveTextContent('library/b.md');
});

test('回收站一键清除需二次确认，可取消，确认后清空列表并提示清除数量', async () => {
  const listTrash = vi
    .fn()
    .mockResolvedValueOnce([
      { id: 'id-clear', originalPath: 'library/old.md', savedAt: '2026-12-26 01:02:03' },
    ])
    .mockResolvedValueOnce([]);
  let finish: (count: number) => void = () => {};
  const clearTrash = vi.fn(
    () =>
      new Promise<number>((resolve) => {
        finish = resolve;
      }),
  );
  render(<DiagnosticsPanel diagnostics={integrityDiagnostics({ listTrash, clearTrash })} />);
  await userEvent.click(screen.getByTestId('diagnostics-tab-data'));
  const clear = await screen.findByTestId('trash-clear');
  expect(clear).toBeEnabled();
  await userEvent.click(clear);
  expect(clearTrash).not.toHaveBeenCalled();
  expect(clear).toHaveTextContent('确认清除全部');
  await userEvent.click(screen.getByTestId('trash-clear-cancel'));
  expect(screen.getByTestId('trash-clear')).toHaveTextContent('清空回收站');

  await userEvent.click(screen.getByTestId('trash-clear'));
  await userEvent.click(screen.getByTestId('trash-clear'));
  expect(clearTrash).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('trash-clear')).toBeDisabled();
  expect(screen.getByTestId('trash-clear')).toHaveTextContent('清除中…');
  expect(screen.getByTestId('trash-restore-id-clear')).toBeDisabled();
  finish(1);
  expect(await screen.findByTestId('trash-message')).toHaveTextContent('已清除 1 项回收站备份');
  expect(await screen.findByTestId('trash-empty')).toBeInTheDocument();
  expect(listTrash).toHaveBeenCalledTimes(2);
  expect(screen.getByTestId('trash-clear')).toBeDisabled();
});

test('回收站一键清除失败展示错误横幅', async () => {
  const listTrash = vi.fn(async () => [
    { id: 'id-fail', originalPath: 'library/old.md', savedAt: '2026-12-26 01:02:03' },
  ]);
  const clearTrash = vi.fn(async () => {
    throw Object.assign(new Error('只读'), { code: 'FILE_READ_ONLY', retryable: false });
  });
  render(<DiagnosticsPanel diagnostics={integrityDiagnostics({ listTrash, clearTrash })} />);
  await userEvent.click(screen.getByTestId('diagnostics-tab-data'));
  await userEvent.click(await screen.findByTestId('trash-clear'));
  await userEvent.click(screen.getByTestId('trash-clear'));
  const alert = await screen.findByTestId('trash-error');
  expect(alert).toHaveTextContent('FILE_READ_ONLY');
  expect(alert).toHaveTextContent('只读');
  expect(screen.getByTestId('trash-list')).toBeInTheDocument();
});

test('恢复进行中按钮禁用并显示恢复中', async () => {
  const pending: { resolve?: (value: { path: string }) => void } = {};
  const restoreTrash = vi.fn(
    () =>
      new Promise<{ path: string }>((resolve) => {
        pending.resolve = resolve;
      }),
  );
  const listTrash = vi.fn(async () => [
    { id: 'id-3', originalPath: 'library/c.md', savedAt: '2026-12-26 03:04:05' },
  ]);
  render(<DiagnosticsPanel diagnostics={integrityDiagnostics({ listTrash, restoreTrash })} />);
  await userEvent.click(screen.getByTestId('diagnostics-tab-data'));
  const button = await screen.findByTestId('trash-restore-id-3');
  await userEvent.click(button);
  expect(screen.getByTestId('trash-restore-id-3')).toBeDisabled();
  expect(screen.getByTestId('trash-restore-id-3')).toHaveTextContent('恢复中…');
  pending.resolve?.({ path: 'library/c.md' });
  expect(await screen.findByTestId('trash-message')).toHaveTextContent('已恢复到 library/c.md');
});

test('重建结果列出跳过文件', async () => {
  const diagnostics = integrityDiagnostics({
    rebuildDatabase: vi.fn(async () => ({
      notes: 1,
      versions: 0,
      skipped: [{ path: 'library/bad.md', reason: '坏 frontmatter' }],
    })),
  });
  render(<DiagnosticsPanel diagnostics={diagnostics} />);
  await userEvent.click(screen.getByTestId('rebuild-db'));
  expect(await screen.findByTestId('rebuild-skipped')).toHaveTextContent('library/bad.md');
});

test('未知模块类型与索引漂移未知时回退显示，重建成功无跳过项', async () => {
  const snapshot = vi.fn(async () => ({
    services: [],
    index: { chunks: 0, drift: null, detail: '尚未检查' },
    workspacePath: '/tmp/ws',
    logsPath: '/tmp/ws/.touchstone/jobs',
    modules: [{ id: 'm1', kind: 'unknown-kind', name: '外部模块', entry: 'x', enabled: false }],
    checkedAt: '2026-12-26T12:00:00+08:00',
  }));
  const rebuildDatabase = vi.fn(async () => ({ notes: 2, versions: 1, skipped: [] }));
  render(
    <DiagnosticsPanel
      diagnostics={integrityDiagnostics({
        snapshot: snapshot as unknown as DiagnosticsService['snapshot'],
        rebuildDatabase,
      })}
    />,
  );
  expect(await screen.findByTestId('diagnostics-index')).toHaveTextContent('未知');
  await userEvent.click(screen.getByTestId('rebuild-db'));
  expect(await screen.findByTestId('rebuild-result')).toHaveTextContent('已重建 2 篇笔记');
  expect(screen.queryByTestId('rebuild-skipped')).not.toBeInTheDocument();
});
