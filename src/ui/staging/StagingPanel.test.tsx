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

function drop(paths: string[]) {
  return {
    dataTransfer: { files: paths.map((path, index) => ({ name: `file-${index}.md`, path })) },
  };
}

test('拖入文件后列出待审核条目并显示覆盖报告与正文', async () => {
  const staging = fakeStaging([{ note: note(), report: report() }]);
  render(<StagingPanel staging={staging} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));

  expect(await screen.findByTestId('staging-title')).toHaveTextContent('备份笔记');
  expect(staging.import).toHaveBeenCalledWith(['/tmp/a.md'], 'zh-Hans');
  expect(screen.getByTestId('coverage-chars')).toHaveTextContent('100.0%');
  await userEvent.click(screen.getByTestId('open-draft-editor'));
  expect((screen.getByLabelText('暂存正文') as HTMLTextAreaElement).value).toContain(
    '每周全量备份。',
  );
  expect(screen.getByRole('dialog', { name: '编辑暂存正文' }).parentElement?.parentElement).toBe(
    document.body,
  );
  await userEvent.click(screen.getByTestId('close-draft-editor'));
  expect(screen.queryByLabelText('暂存正文')).not.toBeInTheDocument();
});

test('进入审核成功后条目移出待审核区并回调提升后的笔记', async () => {
  const onPromoted = vi.fn();
  const staging = fakeStaging([{ note: note(), report: report() }]);
  render(<StagingPanel staging={staging} onPromoted={onPromoted} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');

  await userEvent.click(screen.getByRole('button', { name: '进入审核' }));

  await waitFor(() =>
    expect(onPromoted).toHaveBeenCalledWith(expect.objectContaining({ id: 'note-1' })),
  );
  expect(staging.enterReview).toHaveBeenCalledWith('note-1', 'zh-Hans');
  expect(screen.queryByTestId('staging-title')).not.toBeInTheDocument();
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
  await screen.findByTestId('staging-title');

  expect(screen.getByRole('button', { name: '进入审核' })).toBeDisabled();
  expect(screen.getByTestId('coverage-failures')).toHaveTextContent('字符');
  expect(screen.getByTestId('staging-diff-summary')).toHaveTextContent('字符');
  expect(screen.getByTestId('staging-diff-summary')).toHaveTextContent('40 → 39');
});

test('断图引用在摘要与覆盖报告逐条展示并阻断进入审核', async () => {
  const staging = fakeStaging([
    {
      note: note(),
      report: report({
        brokenRefs: [
          { kind: 'image', ref: 'images/missing.png', reason: '引用的图片不在本次落盘资产中' },
        ],
        verdict: 'needs-confirmation',
      }),
    },
  ]);
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');

  expect(screen.getByTestId('staging-diff-summary')).toHaveTextContent('断图/失效引用');
  expect(screen.getByTestId('coverage-broken-refs')).toHaveTextContent('images/missing.png');
  expect(screen.getByRole('button', { name: '进入审核' })).toBeDisabled();
});

test('进入审核被服务拒绝时显示错误且保留条目', async () => {
  const staging = fakeStaging([{ note: note(), report: report() }], {
    enterReview: vi
      .fn()
      .mockRejectedValue(new TouchstoneError('COVERAGE_FAILED', '覆盖报告未通过')),
  });
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');

  await userEvent.click(screen.getByRole('button', { name: '进入审核' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('覆盖报告未通过');
  expect(screen.getByTestId('staging-title')).toBeInTheDocument();
});

test('导入 Promise 未结束前保持正在导入，结束后才显示完成', async () => {
  let resolveImport: ((items: StagedReview[]) => void) | null = null;
  const staging = fakeStaging([], {
    import: vi.fn(
      () =>
        new Promise<StagedReview[]>((resolve) => {
          resolveImport = resolve;
        }),
    ),
  });
  render(<StagingPanel staging={staging} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));

  expect(await screen.findByText(/正在导入/)).toBeInTheDocument();
  expect(screen.queryByText('导入处理完成，结果见下方待审核区')).not.toBeInTheDocument();
  await act(async () => {
    resolveImport?.([{ note: note(), report: report() }]);
  });
  expect(await screen.findByText('导入处理完成，结果见下方待审核区')).toBeInTheDocument();
  expect(await screen.findByTestId('staging-title')).toHaveTextContent('备份笔记');
});

test('导入失败时在面板内显示原因，不留下空条目', async () => {
  const staging = fakeStaging([], {
    import: vi
      .fn()
      .mockRejectedValue(new TouchstoneError('IMPORT_UNSUPPORTED', '不支持的文件类型')),
  });
  render(<StagingPanel staging={staging} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));

  expect(await screen.findByRole('alert')).toHaveTextContent('不支持的文件类型');
  expect(await screen.findByTestId('error-code')).toHaveTextContent('IMPORT_UNSUPPORTED');
  expect(screen.queryByTestId('staging-title')).not.toBeInTheDocument();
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

  expect(await screen.findByTestId('staging-title')).toHaveTextContent('备份笔记');
  expect(staging.import).toHaveBeenCalledWith(['/tmp/a.md'], 'zh-Hans');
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
  expect(staging.confirmBlock).toHaveBeenCalledWith('note-1', 0, 'zh-Hans');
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
  expect(staging.restoreBlock).toHaveBeenCalledWith('note-1', 0, 'zh-Hans');
});

test('重启后从 staging 读回待审项，不只依赖本次会话', async () => {
  const staging = fakeStaging([], {
    list: vi.fn().mockResolvedValue([{ note: note(), report: report() }]),
  });
  render(<StagingPanel staging={staging} />);

  expect(await screen.findByTestId('staging-title')).toHaveTextContent('备份笔记');
  expect(staging.list).toHaveBeenCalled();
});

test('待审核数量变化时回调计数，供右栏分段显示', async () => {
  const onCountChange = vi.fn();
  const staging = fakeStaging([], {
    list: vi.fn().mockResolvedValue([{ note: note(), report: report() }]),
  });
  render(<StagingPanel staging={staging} onCountChange={onCountChange} />);

  await waitFor(() => expect(onCountChange).toHaveBeenLastCalledWith(1));
});

test('逐指标确认：先展示能力缺口，理由为空时确认按钮禁用', async () => {
  const pending = report({
    ratios: { ...ONE, tableCells: 0.8 },
    limitations: [{ metric: 'tableCells', detail: 'PDF 合并单元格未还原' }],
    verdict: 'needs-confirmation',
  });
  const acknowledge = vi.fn().mockResolvedValue({ note: note(), report: report() });
  const staging = fakeStaging([{ note: note(), report: pending }], { acknowledge });
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');

  expect(screen.getByTestId('coverage-limitations')).toHaveTextContent('PDF 合并单元格未还原');
  const confirm = screen.getByRole('button', { name: '确认该指标' });
  expect(confirm).toBeDisabled();

  await userEvent.type(
    screen.getByLabelText('确认理由-表格单元格'),
    'PDF 合并单元格未还原，跨列只写首列',
  );
  await userEvent.click(confirm);

  expect(acknowledge).toHaveBeenCalledWith(
    'note-1',
    'tableCells',
    'PDF 合并单元格未还原，跨列只写首列',
    'zh-Hans',
  );
  expect(screen.getByRole('button', { name: '进入审核' })).toBeEnabled();
});

test('就地编辑正文后保存并重测走服务 remeasure', async () => {
  const remeasure = vi
    .fn()
    .mockResolvedValue({ note: note({ body: '# 改过\n' }), report: report() });
  const staging = fakeStaging([{ note: note(), report: report() }], { remeasure });
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');

  await userEvent.click(screen.getByTestId('open-draft-editor'));
  const editor = screen.getByLabelText('暂存正文');
  await userEvent.clear(editor);
  await userEvent.type(editor, '# 改过');
  await userEvent.click(screen.getByRole('button', { name: '保存并重测' }));

  expect(remeasure).toHaveBeenCalledWith('note-1', '# 改过', 'zh-Hans');
});

test('清洗正文后清掉落盘前草稿，保存并重测使用清洗后的新正文', async () => {
  const clean = vi
    .fn()
    .mockResolvedValue({ note: note({ body: '# 清洗后\n' }), report: report({ mode: 'clean' }) });
  const staging = fakeStaging([{ note: note(), report: report() }], { clean });
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');

  await userEvent.click(screen.getByTestId('open-draft-editor'));
  const editor = screen.getByLabelText('暂存正文');
  await userEvent.clear(editor);
  await userEvent.type(editor, '# 旧草稿');
  await userEvent.click(screen.getByTestId('close-draft-editor'));

  await userEvent.click(screen.getByTestId('clean-body'));
  await waitFor(() => expect(clean).toHaveBeenCalledWith('note-1', 'zh-Hans'));

  await userEvent.click(screen.getByRole('button', { name: '保存并重测' }));
  expect(staging.remeasure).toHaveBeenCalledWith('note-1', '# 清洗后\n', 'zh-Hans');
});

test('重转调用服务；丢弃后条目移出待审核区', async () => {
  const retransform = vi.fn().mockResolvedValue({ note: note(), report: report() });
  const discard = vi.fn().mockResolvedValue('.touchstone/trash/x/staging-note-1.md');
  const staging = fakeStaging([{ note: note(), report: report() }], { retransform, discard });
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');

  await userEvent.click(screen.getByRole('button', { name: '重转' }));
  expect(retransform).toHaveBeenCalledWith('note-1', 'zh-Hans');

  await userEvent.click(screen.getByRole('button', { name: '丢弃' }));
  await waitFor(() => expect(screen.queryByTestId('staging-title')).not.toBeInTheDocument());
  expect(discard).toHaveBeenCalledWith('note-1');
});

test('原件可读时差异区只展示增删行与上下文', async () => {
  const staging = fakeStaging(
    [{ note: note({ body: '# 备份笔记\n\n每周增量备份。\n' }), report: report() }],
    {
      originalText: vi.fn().mockResolvedValue({
        kind: 'markdown',
        text: '# 备份笔记\n\n每周全量备份。\n',
        reason: null,
      }),
    },
  );
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');

  const diff = await screen.findByTestId('staging-diff');
  expect(screen.getByTestId('staging-diff-stats')).toHaveTextContent('+1 −1');
  expect(diff.querySelector('[data-kind="remove"]')).toHaveTextContent('每周全量备份。');
  expect(diff.querySelector('[data-kind="add"]')).toHaveTextContent('每周增量备份。');
});

test('原件与产出文字一致时给出无差异提示', async () => {
  const body = '# 备份笔记\n\n每周全量备份。\n';
  const staging = fakeStaging([{ note: note({ body }), report: report() }], {
    originalText: vi.fn().mockResolvedValue({ kind: 'markdown', text: body, reason: null }),
  });
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');

  expect(await screen.findByTestId('staging-diff-empty')).toHaveTextContent('未发现文字差异');
  expect(screen.queryByTestId('staging-diff')).not.toBeInTheDocument();
});

test('二进制原件退化为差异说明，提示查看覆盖报告', async () => {
  const staging = fakeStaging([{ note: note(), report: report() }], {
    originalText: vi.fn().mockResolvedValue({
      kind: 'pdf',
      text: null,
      reason: 'PDF 原件不是可读文本，无法逐行对比',
    }),
  });
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.pdf']));
  await screen.findByTestId('staging-title');

  expect(await screen.findByTestId('staging-diff-unavailable')).toHaveTextContent(
    'PDF 原件不是可读文本',
  );
});

test('没有导入记录时差异区说明无法对比', async () => {
  const staging = fakeStaging([{ note: note(), report: report() }]);
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');

  expect(await screen.findByTestId('staging-diff-unavailable')).toHaveTextContent(
    '没有可读的原件记录',
  );
});

test('导入失败时在待审核区显示错误横幅且不留下条目', async () => {
  const staging = fakeStaging([], {
    import: vi.fn().mockRejectedValue(new TouchstoneError('IMPORT_PARSE_FAILED', '无法读取原件')),
  });
  render(<StagingPanel staging={staging} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/broken.md']));

  expect(await screen.findByRole('alert')).toHaveTextContent('无法读取原件');
  expect(screen.queryByTestId('staging-title')).not.toBeInTheDocument();
});

test('丢弃成功后条目消失并回到空态', async () => {
  const staging = fakeStaging([{ note: note(), report: report() }]);
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');

  await userEvent.click(screen.getByRole('button', { name: '丢弃' }));

  await waitFor(() => expect(screen.queryByTestId('staging-title')).not.toBeInTheDocument());
  expect(staging.discard).toHaveBeenCalledWith('note-1');
  expect(screen.getByText(/选择或拖入文件后/)).toBeInTheDocument();
});

test('保存并重测与重转把请求交给服务并刷新条目', async () => {
  const staging = fakeStaging([{ note: note(), report: report() }]);
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');

  await userEvent.click(screen.getByRole('button', { name: '重转' }));
  expect(staging.retransform).toHaveBeenCalledWith('note-1', 'zh-Hans');

  await userEvent.click(screen.getByRole('button', { name: '保存并重测' }));
  expect(staging.remeasure).toHaveBeenCalledWith(
    'note-1',
    expect.stringContaining('备份笔记'),
    'zh-Hans',
  );
});

test('无标题条目显示占位标题，丢弃失败时保留条目并报错', async () => {
  const staging = fakeStaging([{ note: note({ title: '' }), report: report() }], {
    discard: vi.fn().mockRejectedValue(new TouchstoneError('FILE_ESCAPE', '路径越界')),
  });
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));

  expect(await screen.findByTestId('staging-title')).toHaveTextContent('未命名导入');

  await userEvent.click(screen.getByRole('button', { name: '丢弃' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('路径越界');
  expect(screen.getByTestId('staging-title')).toBeInTheDocument();
});

test('重复导入同一篇时按 id 覆盖而不是重复列出', async () => {
  const staging = fakeStaging([{ note: note(), report: report() }]);
  render(<StagingPanel staging={staging} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));

  await waitFor(() => expect(screen.getAllByTestId('staging-title')).toHaveLength(1));
});

test('多个待审核条目时才出现选择列表，单条不占空间', async () => {
  const staging = fakeStaging([
    { note: note(), report: report() },
    { note: note({ id: 'note-2', title: '第二篇' }), report: report() },
  ]);
  render(<StagingPanel staging={staging} />);

  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md', '/tmp/b.md']));

  const items = await screen.findAllByTestId('staging-item');
  expect(items).toHaveLength(2);
  await userEvent.click(items[1] as HTMLElement);
  expect(screen.getByTestId('staging-title')).toHaveTextContent('第二篇');
});

test('点击清洗正文调用 staging.clean 并保持条目可见', async () => {
  const clean = vi.fn().mockResolvedValue({ note: note(), report: report({ mode: 'clean' }) });
  const staging = fakeStaging([{ note: note(), report: report() }], { clean });
  render(<StagingPanel staging={staging} />);
  fireEvent.drop(screen.getByTestId('import-dropzone'), drop(['/tmp/a.md']));
  await screen.findByTestId('staging-title');

  await userEvent.click(screen.getByTestId('clean-body'));

  await waitFor(() => expect(clean).toHaveBeenCalledWith('note-1', 'zh-Hans'));
  expect(screen.getByTestId('staging-title')).toBeInTheDocument();
});
