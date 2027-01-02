import type { CoverageCounts, CoverageReport, Note } from '@kernel';
import type { JobQueue, JobRecord } from '@services';
import type { StagedReview, StagingService } from '@services';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { CoverageReportView, enterReviewBlocked } from './CoverageReport';
import { ImportDropZone } from './ImportDropZone';
import { JobLogPanel } from './JobLogPanel';
import { StagingPanel } from './StagingPanel';

const clock = { now: () => '2026-12-20T10:00:00+08:00' };
const FULL: CoverageCounts = {
  chars: 40,
  headings: 1,
  links: 0,
  images: 0,
  tables: 0,
  tableRows: 0,
  tableCells: 0,
  footnotes: 0,
};
const ONE: CoverageCounts = {
  chars: 1,
  headings: 1,
  links: 1,
  images: 1,
  tables: 1,
  tableRows: 1,
  tableCells: 1,
  footnotes: 1,
};

function englishServices() {
  window.localStorage.clear();
  const services = createTestServices();
  services.locale.set('en');
  return services;
}

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-1',
    title: 'Backup note',
    status: 'draft',
    verdict: 'open',
    tags: [],
    source: {
      kind: 'markdown',
      path: 'inbox/originals/x.md',
      sha256: 'x',
      importedAt: clock.now(),
    },
    cleaning: { mode: 'fidelity', report: '.touchstone/coverage/note-1.json', coverage: 1 },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '# Backup note\n\nWeekly full backup.\n',
    ...overrides,
  };
}

function report(overrides: Partial<CoverageReport> = {}): CoverageReport {
  return {
    noteId: 'note-1',
    mode: 'fidelity',
    origin: 'import',
    engine: { id: 'builtin', version: '1.0.0' },
    source: FULL,
    output: FULL,
    ratios: ONE,
    unmeasured: [],
    acknowledged: [],
    limitations: [],
    removedBlocks: [],
    warnings: [],
    verdict: 'pass',
    ...overrides,
  };
}

function fakeStaging(
  items: StagedReview[],
  overrides: Partial<StagingService> = {},
): StagingService {
  return {
    import: vi.fn().mockResolvedValue(items),
    list: vi.fn().mockResolvedValue([]),
    review: vi.fn().mockResolvedValue(items[0]!),
    clean: vi.fn().mockResolvedValue(items[0]!),
    confirmBlock: vi.fn().mockResolvedValue(items[0]!),
    restoreBlock: vi.fn().mockResolvedValue(items[0]!),
    acknowledge: vi.fn().mockResolvedValue(items[0]!),
    remeasure: vi.fn().mockResolvedValue(items[0]!),
    retransform: vi.fn().mockResolvedValue(items[0]!),
    originalText: vi.fn().mockResolvedValue(null),
    discard: vi
      .fn()
      .mockResolvedValue('.touchstone/trash/2026-12-20T10:00:00+08:00/staging-note-1.md'),
    enterReview: vi.fn().mockResolvedValue(note({ status: 'reviewed' })),
    ...overrides,
  };
}

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
  delete document.documentElement.dataset.locale;
});

test('English：ImportDropZone 默认文案、aria 与浏览器预览提示', async () => {
  renderWithServices(
    <ImportDropZone onImport={vi.fn().mockResolvedValue(undefined)} />,
    englishServices(),
  );

  expect(screen.getByRole('button', { name: 'Choose or drop files to import' })).toBeVisible();
  expect(
    screen.getByText('Click to choose, or drop PDF / HTML / EPUB / Markdown / TXT / images'),
  ).toBeVisible();
  expect(
    screen.getByText(
      'Images (PNG / JPG / WebP / HEIC, etc.) use native OCR; verify recognized text against the original.',
    ),
  ).toBeVisible();
  expect(
    screen.getByText(
      'Originals are kept by SHA-256 and imports go to the review queue first; dragging works too.',
    ),
  ).toBeVisible();

  await userEvent.click(screen.getByRole('button', { name: 'Choose or drop files to import' }));
  expect(
    screen.getByText(
      'Browser preview cannot open the system file dialog. Drag files into this area.',
    ),
  ).toBeVisible();

  fireEvent.drop(screen.getByTestId('import-dropzone'), {
    dataTransfer: { files: [{ name: 'a.md', path: '/tmp/a.md' }] },
  });
  expect(
    await screen.findByText('Import finished; results appear in the review area below'),
  ).toBeVisible();
});

test('English：CoverageReport 判定、引擎、块类型、缺口与删除块文案', () => {
  const view = report({
    ratios: { ...ONE, tableCells: 0.8 },
    verdict: 'needs-confirmation',
    limitations: [{ metric: 'tableCells', detail: 'Merged cells were not restored' }],
    removedBlocks: [
      {
        kind: 'header',
        text: 'Running header',
        page: 2,
        bbox: [1, 2, 3, 4],
        reason: 'Header/footer',
        confirmed: false,
      },
    ],
    blockTypes: { text: 3, heading: 1 },
    warnings: ['Page 3 has no text layer'],
  });
  renderWithServices(
    <CoverageReportView report={view} onConfirmBlock={vi.fn()} onRestoreBlock={vi.fn()} />,
    englishServices(),
  );

  expect(screen.getByRole('region', { name: 'Coverage report' })).toBeVisible();
  expect(screen.getByTestId('coverage-verdict')).toHaveTextContent('Needs confirmation');
  expect(screen.getByTestId('coverage-origin')).toHaveTextContent('Import');
  expect(screen.getByTestId('coverage-engine')).toHaveTextContent('Built-in parser 1.0.0');
  expect(screen.getByTestId('coverage-chars')).toHaveTextContent('100.0%');
  expect(screen.getByText('Threshold 99.9%')).toBeVisible();
  expect(screen.getByTestId('coverage-block-type-text')).toHaveTextContent('Body: 3 blocks');
  expect(screen.getByTestId('coverage-block-type-heading')).toHaveTextContent('Heading: 1 block');
  expect(screen.getByTestId('coverage-limitations')).toHaveTextContent(
    'Table cells: Merged cells were not restored',
  );
  expect(screen.getByTestId('coverage-ack')).toHaveTextContent('1 metric pending confirmation');
  expect(screen.getByLabelText('Confirmation reason for Table cells')).toHaveAttribute(
    'placeholder',
    'Explain why this gap is acceptable',
  );
  expect(screen.getByRole('button', { name: 'Confirm metric' })).toBeDisabled();
  expect(screen.getByText('1 removed block')).toBeVisible();
  expect(screen.getByTestId('removed-block')).toHaveTextContent('Page 2 · bbox 1,2,3,4');
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Restore' })).toBeEnabled();
  expect(screen.getByRole('list', { name: 'Import warnings' })).toHaveTextContent(
    'Page 3 has no text layer',
  );

  expect(enterReviewBlocked(view, { locale: 'en' })).toContain(
    '1 coverage metric is still unconfirmed; cannot enter review',
  );
  expect(enterReviewBlocked(report({ origin: 'manual' }), { locale: 'en' })).toContain(
    'Manual notes require checking "I have verified the fidelity baseline" before entering review',
  );
});

test('English：JobLogPanel 标题、按钮、空态与状态标签', async () => {
  const rows: JobRecord[] = [
    {
      id: 'j1',
      kind: 'import',
      status: 'succeeded',
      input: { sourcePath: '/tmp/a.md' },
      output: { noteIds: ['note-1'], deduped: false },
      error: null,
      startedAt: '2026-12-20T10:00:00',
      finishedAt: '2026-12-20T10:00:01',
    },
  ];
  const queueOf = (records: JobRecord[]): JobQueue => ({
    enqueue: vi.fn(),
    finish: vi.fn(),
    status: vi.fn(),
    list: vi.fn().mockResolvedValue(records),
    clear: vi.fn().mockResolvedValue(records.length),
  });
  const view = renderWithServices(<JobLogPanel jobs={queueOf(rows)} />, englishServices());

  expect(screen.getByRole('region', { name: 'Job log' })).toBeVisible();
  expect(screen.getByText('Jobs · Latest 10')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Refresh' })).toBeVisible();
  expect(await screen.findByTestId('job-row')).toHaveTextContent('Completed');
  expect(screen.getByRole('button', { name: 'Clear history' })).toBeEnabled();
  view.unmount();

  renderWithServices(<JobLogPanel jobs={queueOf([])} />, englishServices());
  expect(await screen.findByText('No job records yet.')).toBeVisible();
});

test('English：StagingPanel 空态、阻断原因、操作按钮与差异区', async () => {
  const pending = report({
    ratios: { ...ONE, tableCells: 0.8 },
    verdict: 'needs-confirmation',
    limitations: [{ metric: 'tableCells', detail: 'Merged cells were not restored' }],
    removedBlocks: [
      {
        kind: 'nav',
        text: 'Site nav',
        sourceOffset: [10, 20],
        reason: 'Non-body element',
        confirmed: false,
      },
    ],
  });
  const staging = fakeStaging([], {
    list: vi.fn().mockResolvedValue([{ note: note(), report: pending }]),
    originalText: vi.fn().mockResolvedValue({
      kind: 'pdf',
      text: null,
      reason: 'PDF original is not readable text; cannot compare line by line',
    }),
  });
  renderWithServices(<StagingPanel staging={staging} />, englishServices());

  expect(await screen.findByTestId('staging-title')).toHaveTextContent('Backup note');
  expect(screen.getByRole('region', { name: 'Import review' })).toBeVisible();
  expect(screen.getByRole('region', { name: 'Coverage report' })).toBeVisible();
  expect(screen.getByTestId('enter-review-blocked')).toHaveTextContent(
    '1 removed block is still unconfirmed; cannot enter review; 1 coverage metric is still unconfirmed; cannot enter review',
  );
  expect(screen.getByRole('button', { name: 'Enter review' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Save and re-measure' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Clean body' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Retransform' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Discard' })).toBeEnabled();
  expect(screen.getByText('Diff · Compared with original')).toBeVisible();
  expect(
    await screen.findByText(
      'PDF original is not readable text; cannot compare line by line; rely on the coverage report and removed blocks above.',
    ),
  ).toBeVisible();
  expect(screen.getByText('Staged body')).toBeVisible();
  expect(screen.getByText('35 characters')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Edit body' })).toBeEnabled();
  expect(screen.getByText('1 removed block')).toBeVisible();

  await userEvent.click(screen.getByRole('button', { name: 'Discard' }));
  await waitFor(() => expect(staging.discard).toHaveBeenCalledWith('note-1'));
  expect(await screen.findByText(/Choose or drop files/)).toBeVisible();
});
