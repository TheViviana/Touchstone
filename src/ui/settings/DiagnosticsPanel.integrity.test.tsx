import type { DiagnosticsService } from '@services';
import { screen } from '@testing-library/react';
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
  await userEvent.click(await screen.findByTestId('check-integrity'));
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
  await userEvent.click(await screen.findByTestId('check-integrity'));
  expect(await screen.findByTestId('integrity-error')).toHaveTextContent('检查失败：数据库被占用');
  expect(screen.queryByTestId('integrity-report')).not.toBeInTheDocument();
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
  await userEvent.click(await screen.findByTestId('check-integrity'));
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
  await userEvent.click(await screen.findByTestId('check-integrity'));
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
  await userEvent.click(await screen.findByTestId('check-integrity'));
  expect(await screen.findByTestId('integrity-error')).toHaveTextContent('检查失败：数据库被占用');
  await userEvent.click(screen.getByTestId('check-integrity'));
  expect(await screen.findByTestId('integrity-clean')).toBeInTheDocument();
  expect(screen.queryByTestId('integrity-error')).not.toBeInTheDocument();
  expect(checkIntegrity).toHaveBeenCalledTimes(2);
});
