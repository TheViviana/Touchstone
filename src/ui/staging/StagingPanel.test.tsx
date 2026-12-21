import type { CoverageCounts, CoverageReport, Note } from '@kernel';
import { TouchstoneError } from '@kernel';
import type { FileDropHandlers } from '@ports';
import type { StagedReview, StagingService } from '@services';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { StagingPanel } from './StagingPanel';

const clock = { now: () => '2026-12-20T10:00:00+08:00' };
const FULL: CoverageCounts = {
  chars: 40,
  headings: 1,
  links: 0,
  images: 0,
  tables: 0,
  footnotes: 0,
};
const ONE: CoverageCounts = { chars: 1, headings: 1, links: 1, images: 1, tables: 1, footnotes: 1 };

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-1',
    title: '备份笔记',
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
    body: '# 备份笔记\n\n每周全量备份。\n',
    ...overrides,
  };
}

function report(overrides: Partial<CoverageReport> = {}): CoverageReport {
  return {
    noteId: 'note-1',
    mode: 'fidelity',
    origin: 'import',
    source: FULL,
    output: FULL,
    ratios: ONE,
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
    review: vi.fn().mockResolvedValue(items[0]!),
    confirmBlock: vi.fn().mockResolvedValue(items[0]!),
    restoreBlock: vi.fn().mockResolvedValue(items[0]!),
    enterReview: vi.fn().mockResolvedValue(note({ status: 'reviewed' })),
    ...overrides,
  };
}

function drop(paths: string[]) {
  return {
    dataTransfer: { files: paths.map((path, index) => ({ name: `file-${index}.md`, path })) },
  };
}

test('拖入文件后列出待审核条目并显示覆盖报告与正文', async () => {
  const staging = fakeStaging([{ note: note(), report: report() }]);
  render(<StagingPanel staging={staging} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));

  expect(await screen.findByTestId('staging-item')).toHaveTextContent('备份笔记');
  expect(staging.import).toHaveBeenCalledWith(['/tmp/a.md']);
  expect(screen.getByTestId('coverage-chars')).toHaveTextContent('100.0%');
  expect(screen.getByText('每周全量备份。')).toBeInTheDocument();
});

test('进入审核成功后条目移出待审核区并回调提升后的笔记', async () => {
  const onPromoted = vi.fn();
  const staging = fakeStaging([{ note: note(), report: report() }]);
  render(<StagingPanel staging={staging} onPromoted={onPromoted} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-item');

  await userEvent.click(screen.getByRole('button', { name: '进入审核' }));

  await waitFor(() =>
    expect(onPromoted).toHaveBeenCalledWith(expect.objectContaining({ id: 'note-1' })),
  );
  expect(staging.enterReview).toHaveBeenCalledWith('note-1');
  expect(screen.queryByTestId('staging-item')).not.toBeInTheDocument();
});

test('报告不达标时进入审核按钮禁用并写明失败项', async () => {
  const staging = fakeStaging([
    {
      note: note(),
      report: report({
        output: { ...FULL, chars: 39 },
        ratios: { ...ONE, chars: 0.975 },
        verdict: 'fail',
      }),
    },
  ]);
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-item');

  expect(screen.getByRole('button', { name: '进入审核' })).toBeDisabled();
  expect(screen.getByTestId('coverage-failures')).toHaveTextContent('字符');
});

test('进入审核被服务拒绝时显示错误且保留条目', async () => {
  const staging = fakeStaging([{ note: note(), report: report() }], {
    enterReview: vi
      .fn()
      .mockRejectedValue(new TouchstoneError('COVERAGE_FAILED', '覆盖报告未通过')),
  });
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-item');

  await userEvent.click(screen.getByRole('button', { name: '进入审核' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('覆盖报告未通过');
  expect(screen.getByTestId('staging-item')).toBeInTheDocument();
});

test('导入失败时在面板内显示原因，不留下空条目', async () => {
  const staging = fakeStaging([], {
    import: vi
      .fn()
      .mockRejectedValue(new TouchstoneError('IMPORT_UNSUPPORTED', '不支持的文件类型')),
  });
  render(<StagingPanel staging={staging} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.docx']));

  expect(await screen.findByRole('alert')).toHaveTextContent('不支持的文件类型');
  expect(screen.queryByTestId('staging-item')).not.toBeInTheDocument();
});

test('原生窗口拖放订阅接入后走同一条导入流程', async () => {
  let handlers: FileDropHandlers | null = null;
  const subscribe = vi.fn(async (next: FileDropHandlers) => {
    handlers = next;
    return () => undefined;
  });
  const staging = fakeStaging([{ note: note(), report: report() }]);
  render(<StagingPanel staging={staging} subscribe={subscribe} />);
  await waitFor(() => expect(subscribe).toHaveBeenCalled());

  act(() => handlers?.onDrop(['/tmp/a.md']));

  expect(await screen.findByTestId('staging-item')).toHaveTextContent('备份笔记');
  expect(staging.import).toHaveBeenCalledWith(['/tmp/a.md']);
});

const REMOVED = {
  kind: 'nav',
  text: '站点导航',
  sourceOffset: [10, 20] as [number, number],
  reason: '非正文元素',
  confirmed: false,
};

test('确认删除块后条目按服务返回的报告刷新', async () => {
  const confirmed = report({ removedBlocks: [{ ...REMOVED, confirmed: true }] });
  const staging = fakeStaging([{ note: note(), report: report({ removedBlocks: [REMOVED] }) }], {
    confirmBlock: vi.fn().mockResolvedValue({ note: note(), report: confirmed }),
  });
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('removed-block');

  await userEvent.click(screen.getByRole('button', { name: '确认' }));

  await waitFor(() => expect(screen.getByTestId('removed-block')).toHaveTextContent('已确认'));
  expect(staging.confirmBlock).toHaveBeenCalledWith('note-1', 0);
});

test('恢复删除块后块从报告里消失，并调用服务的恢复方法', async () => {
  const staging = fakeStaging([{ note: note(), report: report({ removedBlocks: [REMOVED] }) }], {
    restoreBlock: vi.fn().mockResolvedValue({ note: note(), report: report() }),
  });
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('removed-block');

  await userEvent.click(screen.getByRole('button', { name: '恢复' }));

  await waitFor(() => expect(screen.queryByTestId('removed-block')).not.toBeInTheDocument());
  expect(staging.restoreBlock).toHaveBeenCalledWith('note-1', 0);
});
