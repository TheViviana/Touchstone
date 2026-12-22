import type { CoverageReport, Note } from '@kernel';
import { TouchstoneError } from '@kernel';
import type { BaselineReview, CleanService } from '@services';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { BaselinePanel } from './BaselinePanel';

const clock = { now: () => '2026-12-20T10:00:00+08:00' };

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-1',
    title: '手写笔记',
    status: 'draft',
    verdict: 'open',
    tags: [],
    source: { kind: 'manual', path: '', sha256: '', importedAt: clock.now() },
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
    body: '# 手写笔记\n',
    ...overrides,
  };
}

function baselineReport(overrides: Partial<CoverageReport> = {}): CoverageReport {
  const counts = {
    chars: 40,
    headings: 1,
    links: 0,
    images: 0,
    tables: 0,
    tableRows: 0,
    tableCells: 0,
    footnotes: 0,
  };
  return {
    noteId: 'note-1',
    mode: 'fidelity',
    origin: 'manual',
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
    verdict: 'pass',
    ...overrides,
  };
}

function fakeCleaning(review: BaselineReview, overrides: Partial<CleanService> = {}): CleanService {
  return {
    record: vi.fn().mockResolvedValue({
      path: '.touchstone/coverage/note-1.json',
      coverage: 1,
    }),
    reviewBaseline: vi.fn().mockResolvedValue(review),
    enterReview: vi.fn().mockResolvedValue(note({ status: 'reviewed' })),
    ...overrides,
  };
}

test('加载后显示手写保真基线，未勾选时不能进入审核', async () => {
  const cleaning = fakeCleaning({ note: note(), report: baselineReport() });

  render(<BaselinePanel cleaning={cleaning} noteId="note-1" dirty={false} />);

  expect(await screen.findByTestId('coverage-chars')).toHaveTextContent('100.0%');
  expect(screen.getByTestId('coverage-origin')).toHaveTextContent('手写');
  expect(screen.getByTestId('enter-review-blocked')).toHaveTextContent('保真基线');
  expect(screen.getByRole('button', { name: '进入审核' })).toBeDisabled();
  expect(cleaning.reviewBaseline).toHaveBeenCalledWith('note-1');
});

test('勾选保真基线后进入审核并回调提升后的笔记', async () => {
  const onPromoted = vi.fn();
  const cleaning = fakeCleaning({ note: note(), report: baselineReport() });
  render(
    <BaselinePanel cleaning={cleaning} noteId="note-1" dirty={false} onPromoted={onPromoted} />,
  );
  await screen.findByTestId('coverage-chars');

  await userEvent.click(screen.getByRole('checkbox', { name: '我已核对保真基线' }));
  await userEvent.click(screen.getByRole('button', { name: '进入审核' }));

  await waitFor(() =>
    expect(onPromoted).toHaveBeenCalledWith(expect.objectContaining({ status: 'reviewed' })),
  );
  expect(cleaning.enterReview).toHaveBeenCalledWith('note-1');
});

test('有未保存修改时禁用进入审核并提示先保存', async () => {
  const cleaning = fakeCleaning({ note: note(), report: baselineReport() });
  render(<BaselinePanel cleaning={cleaning} noteId="note-1" dirty />);
  await screen.findByTestId('coverage-chars');

  await userEvent.click(screen.getByRole('checkbox', { name: '我已核对保真基线' }));

  expect(screen.getByRole('button', { name: '进入审核' })).toBeDisabled();
  expect(screen.getByTestId('enter-review-blocked')).toHaveTextContent('先保存');
});

test('进入审核被拒时显示原因并保留基线报告', async () => {
  const cleaning = fakeCleaning(
    { note: note(), report: baselineReport() },
    {
      enterReview: vi
        .fn()
        .mockRejectedValue(new TouchstoneError('COVERAGE_FAILED', '覆盖报告未通过')),
    },
  );
  render(<BaselinePanel cleaning={cleaning} noteId="note-1" dirty={false} />);
  await screen.findByTestId('coverage-chars');

  await userEvent.click(screen.getByRole('checkbox', { name: '我已核对保真基线' }));
  await userEvent.click(screen.getByRole('button', { name: '进入审核' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('覆盖报告未通过');
  expect(screen.getByTestId('coverage-chars')).toBeInTheDocument();
});

test('没有基线时写明无法进入审核', async () => {
  const cleaning = fakeCleaning({ note: note(), report: null });

  render(<BaselinePanel cleaning={cleaning} noteId="note-1" dirty={false} />);

  expect(await screen.findByTestId('baseline-missing')).toHaveTextContent('还没有保真基线');
  expect(screen.queryByRole('button', { name: '进入审核' })).not.toBeInTheDocument();
});
