import type { Locale } from '@kernel';
import type { DiagnosticsService } from '@services';
import { act, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { DiagnosticsPanel } from './DiagnosticsPanel';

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

function diagnosticsMock() {
  const snapshot = vi.fn(async (locale?: Locale) => ({
    services: [
      {
        id: 'rag' as const,
        name: locale === 'en' ? 'Built-in retrieval engine' : '内置检索引擎',
        status: 'ok' as const,
        detail:
          locale === 'en' ? 'Connected, index consistent (2 chunks)' : '已连接，索引一致（2 块）',
      },
    ],
    index: {
      chunks: 2,
      drift: false,
      detail: locale === 'en' ? 'Index consistent (2 chunks)' : '索引一致（2 块）',
    },
    workspacePath: '/tmp/ws',
    logsPath: '/tmp/ws/.touchstone/jobs',
    modules: [
      {
        id: 'importer-pdf',
        kind: 'importer',
        name: 'PDF 导入器',
        entry: 'importer.pdf',
        enabled: true,
      },
      {
        id: 'custom-tool',
        kind: 'unknown-kind',
        name: 'Custom Tool',
        entry: 'custom',
        enabled: false,
        reason: 'boom',
      },
    ],
    checkedAt: CHECKED_AT,
  }));
  const diagnostics: DiagnosticsService = {
    snapshot,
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
  };
  return { diagnostics, snapshot };
}

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
  delete document.documentElement.dataset.locale;
});

test('英文 locale：传 locale 给 snapshot，体检项与内置模块名称为英文，未知模块回落原值', async () => {
  const services = createTestServices();
  services.locale.set('en');
  const { diagnostics, snapshot } = diagnosticsMock();
  renderWithServices(<DiagnosticsPanel diagnostics={diagnostics} />, services);

  expect(await screen.findByTestId('health-overview')).toBeInTheDocument();
  await waitFor(() => expect(snapshot).toHaveBeenCalledWith('en'));
  expect(screen.getByTestId('health-overall')).toHaveTextContent('All healthy');
  expect(screen.getByTestId('health-item-consistency')).toHaveTextContent(
    'Database & note consistency',
  );
  expect(screen.getByTestId('health-item-consistency')).toHaveTextContent(
    'Notes and database are consistent',
  );
  expect(screen.getByTestId('health-item-services')).toHaveTextContent(
    'All services are available',
  );
  expect(screen.getByTestId('health-item-index')).toHaveTextContent(
    'Index matches published knowledge',
  );
  expect(screen.queryByTestId('service-health-rag')).not.toBeInTheDocument();
  expect(screen.queryByTestId('diagnostics-index')).not.toBeInTheDocument();
  const moduleList = screen.getByTestId('module-list');
  expect(moduleList).toHaveTextContent('PDF importer (Importer) · enabled');
  expect(moduleList).toHaveTextContent('Custom Tool (unknown-kind) · disabled: boom');
});

test('切换语言后重新按新 locale 拉取快照并更新体检与模块文案', async () => {
  const services = createTestServices();
  const { diagnostics, snapshot } = diagnosticsMock();
  const tree: ReactElement = <DiagnosticsPanel diagnostics={diagnostics} />;
  renderWithServices(tree, services);

  expect(await screen.findByTestId('health-overview')).toBeInTheDocument();
  await waitFor(() => expect(snapshot).toHaveBeenCalledWith('zh-Hans'));
  expect(screen.getByTestId('health-overall')).toHaveTextContent('整体正常');
  expect(screen.getByTestId('module-list')).toHaveTextContent('PDF 导入器（导入器）· 启用');

  act(() => services.locale.set('en'));

  await waitFor(() => expect(snapshot).toHaveBeenCalledWith('en'));
  expect(await screen.findByTestId('health-overall')).toHaveTextContent('All healthy');
  expect(screen.getByTestId('module-list')).toHaveTextContent('PDF importer (Importer) · enabled');
});
