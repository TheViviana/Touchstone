import { createMemoryJobQueue, createMemoryNoteRepository } from '@adapters';
import type { Note } from '@kernel';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { createWorkspaceStore } from '@services';
import type {
  CleanService,
  FileDropHandlers,
  FileDropSubscribe,
  PublishPipeline,
  StagingService,
  TranslateService,
} from '@services';
import { App } from './App';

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
const ids = { next: (prefix: string) => `${prefix}-1` };

function stagingStub(overrides: Partial<StagingService> = {}): StagingService {
  return {
    import: async () => [],
    list: async () => [],
    review: async () => {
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

test('删除笔记需二次确认，确认后从知识库移除', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
  const remove = vi.spyOn(repository, 'remove');

  render(<App store={store} />);
  await userEvent.click(screen.getByTestId('delete-note'));
  expect(screen.getByTestId('delete-confirm')).toBeInTheDocument();

  await userEvent.click(screen.getByTestId('delete-confirm-yes'));

  await waitFor(() => expect(screen.queryByTestId('note-row')).not.toBeInTheDocument());
  expect(remove).toHaveBeenCalledWith('n1');
});

test('工作台可打开笔记、编辑正文、保存并渲染表格', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');

  render(<App store={store} />);
  expect(screen.getByLabelText('笔记标题')).toHaveValue('备份策略');

  await userEvent.click(screen.getByRole('button', { name: '阅读模式' }));
  expect(screen.getByRole('table')).toBeInTheDocument();
  expect(screen.getByRole('cell', { name: '每周' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '编辑模式' }));

  const body = await screen.findByLabelText('Markdown 正文');
  await userEvent.clear(body);
  await userEvent.type(body, '新的正文');
  await userEvent.click(screen.getByRole('button', { name: '保存' }));

  await waitFor(() => expect(store.getSnapshot().dirty).toBe(false));
  expect((await repository.read('n1')).body).toBe('新的正文');
});

test('搜索过滤笔记列表', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  render(<App store={store} />);

  await userEvent.type(screen.getByLabelText('搜索笔记'), '不存在');
  expect(screen.queryByRole('button', { name: /备份策略/ })).not.toBeInTheDocument();
});

test('列表只保留标题与审核状态两行，不再展示正文摘录', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  render(<App store={store} />);

  const row = screen.getByTestId('note-row');
  expect(row).toHaveTextContent('备份策略');
  expect(row).toHaveTextContent('草稿 · 待验证');
  expect(screen.queryByTestId('note-excerpt')).not.toBeInTheDocument();
  expect(row).not.toHaveTextContent('全量');
});

test('冲突时可放弃本地并恢复磁盘版本', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
  store.updateBody('本地草稿');
  await repository.write({ ...sample(), body: '外部版本' });
  await expect(store.save()).resolves.toBe(false);
  expect(store.getSnapshot().conflict).toBe(true);

  render(<App store={store} />);
  expect(screen.getByRole('alert')).toHaveTextContent('磁盘文件已被外部修改');
  await userEvent.click(screen.getByRole('button', { name: '放弃本地' }));

  await waitFor(() => expect(store.getSnapshot().conflict).toBe(false));
  expect(store.getSnapshot().active?.body).toBe('外部版本');
  expect(await screen.findByLabelText('Markdown 正文')).toHaveValue('外部版本');
});

test('无法解析的笔记在界面上标红提示', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const withIssue = {
    ...repository,
    listInvalid: async () => [
      { path: 'library/bad.md', message: 'frontmatter 校验失败：title 必填' },
    ],
  };
  const store = createWorkspaceStore({ repository: withIssue, clock, ids });
  await store.load();

  render(<App store={store} />);

  const issues = screen.getByTestId('note-issues');
  expect(issues).toHaveTextContent('library/bad.md');
  expect(issues).toHaveTextContent('frontmatter 校验失败');
});

test('证伪台统计等于逐篇重算并随结论同步', async () => {
  const repository = createMemoryNoteRepository(
    [sample(), sample({ id: 'n2', title: '恢复演练', verdict: 'supported', tags: ['恢复'] })],
    clock,
  );
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
  render(<App store={store} />);

  expect(screen.getByTestId('stat-notes')).toHaveTextContent('2');
  expect(screen.getByTestId('stat-tags')).toHaveTextContent('2');
  expect(screen.getByTestId('stat-verified')).toHaveTextContent('1');
  expect(screen.getByTestId('stat-open')).toHaveTextContent('1');

  await userEvent.click(screen.getByRole('button', { name: '支持' }));
  expect(screen.getByTestId('stat-verified')).toHaveTextContent('2');
  expect(screen.getByTestId('stat-open')).toHaveTextContent('0');
});

test('标签筛选、视图切换与大纲开关都作用于界面', async () => {
  const repository = createMemoryNoteRepository(
    [
      sample({ body: '# 备份\n\n| 项目 | 频率 |\n| --- | --- |\n| 全量 | 每周 |' }),
      sample({ id: 'n2', title: '恢复演练', tags: ['恢复'] }),
    ],
    clock,
  );
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
  render(<App store={store} />);

  expect(screen.getAllByTestId('note-row')).toHaveLength(2);
  await userEvent.click(screen.getByRole('button', { name: /#备份/ }));
  expect(screen.queryByRole('button', { name: /恢复演练/ })).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '全部' }));
  expect(screen.getAllByTestId('note-row')).toHaveLength(2);

  await userEvent.click(screen.getByRole('button', { name: '阅读模式' }));
  expect(screen.getByLabelText('阅读视图')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '分栏模式' }));
  expect(screen.getByLabelText('分栏预览')).toBeInTheDocument();

  expect(screen.getAllByRole('navigation', { name: '文章大纲' })).toHaveLength(2);
  await userEvent.click(screen.getByRole('button', { name: '切换大纲' }));
  expect(screen.queryAllByRole('navigation', { name: '文章大纲' })).toHaveLength(0);
});

test('顶栏可切换主题并落到根节点属性', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  render(<App store={store} />);

  const toggle = screen.getByRole('button', { name: '切换主题' });
  const before = document.documentElement.dataset.theme;
  await userEvent.click(toggle);

  expect(document.documentElement.dataset.theme).not.toBe(before);
  expect(window.localStorage.getItem('touchstone.theme')).toBe(
    document.documentElement.dataset.theme,
  );
});

test('任务队列收进标题栏浮层，点开后展示最近任务与失败原因', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  const jobs = createMemoryJobQueue({ clock, ids });
  const job = await jobs.enqueue({ kind: 'import', input: { sourcePath: 'a.docx' } });
  await jobs.finish({ id: job.id, status: 'failed', error: '不支持的文件类型：a.docx' });

  render(<App store={store} jobs={jobs} />);

  expect(screen.queryByTestId('job-row')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '最近任务' }));

  const row = await screen.findByTestId('job-row');
  expect(row).toHaveTextContent('import');
  expect(row).toHaveTextContent('不支持的文件类型：a.docx');
});

test('左右侧栏可折叠并在再次点击后恢复', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
  render(<App store={store} />);

  await userEvent.click(screen.getByTestId('nav-chat'));
  await userEvent.click(screen.getByTestId('nav-workspace'));

  await userEvent.click(screen.getByRole('button', { name: '收起知识库' }));
  expect(screen.getByLabelText('搜索笔记')).not.toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: '展开知识库' }));
  expect(screen.getByLabelText('搜索笔记')).toBeVisible();

  await userEvent.click(screen.getByRole('button', { name: '收起阅读与审核' }));
  expect(screen.getByRole('region', { name: '文章关联', hidden: true })).not.toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: '展开阅读与审核' }));
  expect(screen.getByRole('region', { name: '文章关联' })).toBeVisible();
});

test('未打开笔记时右栏只有待审核，打开笔记后出现文章关联并可切换', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  const staging = stagingStub();

  render(<App store={store} staging={staging} />);

  expect(screen.getByRole('button', { name: '待审核' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: '文章关联' })).not.toBeInTheDocument();
  expect(screen.getByTestId('import-dropzone')).toBeVisible();

  await userEvent.click(screen.getByTestId('note-row'));

  // 打开笔记是异步读库：CI（Linux）比本机慢，等按钮出现再断言，避免竞态。
  expect(await screen.findByRole('button', { name: '文章关联' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.getByRole('region', { name: '文章关联' })).toBeVisible();
  expect(screen.getByTestId('import-dropzone')).not.toBeVisible();

  await userEvent.click(screen.getByRole('button', { name: '待审核' }));
  expect(screen.getByTestId('import-dropzone')).toBeVisible();
  expect(screen.getByRole('region', { name: '文章关联', hidden: true })).not.toBeVisible();

  await userEvent.click(screen.getByRole('button', { name: '文章关联' }));
  expect(screen.getByRole('region', { name: '文章关联' })).toBeVisible();
});

test('右栏双链跳转后可用返回按钮原路退回', async () => {
  const repository = createMemoryNoteRepository(
    [
      sample({ id: 'n1', title: '甲篇', body: '见 [[乙篇]]' }),
      sample({ id: 'n2', title: '乙篇', body: '回到 [[甲篇]]' }),
    ],
    clock,
  );
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
  render(<App store={store} />);

  const rail = await screen.findByRole('region', { name: '文章关联' });
  const links = within(rail).getByRole('region', { name: '双链' });
  await userEvent.click(within(links).getByRole('button', { name: '乙篇' }));
  await waitFor(() => expect(screen.getByLabelText('笔记标题')).toHaveValue('乙篇'));

  // 跳转后文章关联栏会因 key 变化重建，返回按钮要在新节点上查找。
  const nextRail = screen.getByRole('region', { name: '文章关联' });
  await userEvent.click(within(nextRail).getByRole('button', { name: '返回上一篇' }));
  await waitFor(() => expect(screen.getByLabelText('笔记标题')).toHaveValue('甲篇'));
});

test('待审核计数以红色数字出现在审核台头部，点数字可看待审标题', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
  const staging = stagingStub({
    list: async () => [{ note: sample(), report: null }],
  });

  render(<App store={store} staging={staging} />);

  const count = await screen.findByRole('button', { name: '待审核 1 篇，查看标题' });
  expect(count).toHaveTextContent('1');

  // 数字可点：弹出待审核标题列表，点标题回到待审核列表并聚焦该条。
  await userEvent.click(count);
  const popover = await screen.findByRole('dialog', { name: '待审核标题' });
  expect(popover).toHaveTextContent('备份策略');

  await userEvent.click(within(popover).getByRole('button', { name: '备份策略' }));
  expect(screen.queryByRole('dialog', { name: '待审核标题' })).not.toBeInTheDocument();
  expect(screen.getByTestId('import-dropzone')).toBeVisible();
});

test('导入完成后右栏切回待审核并提示处理完成', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
  let handlers: FileDropHandlers | undefined;
  const fileDrop: FileDropSubscribe = async (next) => {
    handlers = next;
    return () => undefined;
  };

  render(
    <App
      store={store}
      staging={stagingStub({ import: async () => [], list: async () => [] })}
      fileDrop={fileDrop}
    />,
  );

  expect(await screen.findByRole('button', { name: '文章关联' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await waitFor(() => expect(handlers).toBeDefined());
  await act(async () => {
    handlers?.onDrop(['/tmp/demo.md']);
  });

  await waitFor(() =>
    expect(screen.getByRole('button', { name: /待审核/ })).toHaveAttribute('aria-pressed', 'true'),
  );
  expect(await screen.findByText('导入处理完成，结果见下方待审核区')).toBeInTheDocument();
});

test('挂载导入待审核区，状态下拉不再提供已审核以绕过闸门', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
  const staging = stagingStub();

  const { unmount } = render(<App store={store} staging={staging} />);

  expect(screen.getByTestId('import-dropzone')).toBeInTheDocument();
  expect(screen.getByRole('option', { name: '草稿' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: '已清洗' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: '已审核' })).not.toBeInTheDocument();

  unmount();
  render(<App store={store} />);
  expect(screen.queryByTestId('import-dropzone')).not.toBeInTheDocument();
});

test('手写笔记显示保真基线，确认后刷新为已审核', async () => {
  const repository = createMemoryNoteRepository(
    [
      sample({
        cleaning: { mode: 'fidelity', report: '.touchstone/coverage/n1.json', coverage: 1 },
      }),
    ],
    clock,
  );
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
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
  const cleaning: CleanService = {
    record: async () => ({ path: '.touchstone/coverage/n1.json', coverage: 1 }),
    reviewBaseline: async (id) => ({
      note: await repository.read(id),
      report: {
        noteId: id,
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
      },
    }),
    enterReview: async (id) => {
      const current = await repository.read(id);
      const promoted = { ...current, status: 'reviewed' as const };
      await repository.write(promoted);
      return promoted;
    },
  };

  render(<App store={store} cleaning={cleaning} />);

  expect(await screen.findByTestId('coverage-chars')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('checkbox', { name: '我已核对保真基线' }));
  await userEvent.click(screen.getByRole('button', { name: '进入审核' }));

  await waitFor(() => expect(screen.queryByTestId('coverage-chars')).not.toBeInTheDocument());
  expect(screen.getByTestId('status-locked')).toHaveTextContent('已审核');
  expect((await repository.read('n1')).status).toBe('reviewed');
});

test('注入发布管线后，详情出现发布/撤回入口，列表显示 publish-log 状态', async () => {
  const repository = createMemoryNoteRepository(
    [
      sample({ status: 'reviewed' }),
      sample({ id: 'n2', title: '恢复演练', status: 'reviewed' }),
      sample({ id: 'n3', title: '', status: 'reviewed' }),
    ],
    clock,
  );
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
  const record = (noteId: string, status: 'published' | 'withdrawn' | 'failed') => ({
    noteId,
    docId: `kb-${noteId}`,
    docUuid: '5ad626d5-3f70-5f68-abea-795c98c51751',
    docPath: `custom-documents/kb-${noteId}.json`,
    publishedTitle: '砚/备份/备份策略.md',
    previousPublishedTitles: [],
    contentHash: 'h',
    publishedAt: '2026/12/23 09:00:00',
    status,
  });
  const pipeline: PublishPipeline = {
    publish: async () => {
      throw new Error('未使用');
    },
    withdraw: async () => {
      throw new Error('未使用');
    },
    records: async () => [
      record('n1', 'published'),
      record('n2', 'withdrawn'),
      record('n3', 'failed'),
    ],
  };

  render(<App store={store} publish={pipeline} />);

  expect(screen.getByTestId('publish-panel')).toBeInTheDocument();
  const dots = await screen.findAllByTestId('note-publish');
  expect(dots).toHaveLength(3);
  const dotOf = (text: string) => dots.find((dot) => dot.textContent?.includes(text));
  expect(dotOf('RAG 已发布')).toHaveClass('note-item__publish--published');
  expect(dotOf('RAG 已撤回')).toHaveClass('note-item__publish--withdrawn');
  expect(dotOf('RAG 不一致')).not.toHaveClass('note-item__publish--published');
  expect(screen.getByTestId('publish-status')).toHaveTextContent('已发布');
  expect(screen.getByTestId('withdraw-action')).toBeEnabled();
});

test('顶栏右上角命令面板按钮打开面板，Esc 关闭且不影响笔记', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');

  render(<App store={store} />);

  await userEvent.click(screen.getByTestId('open-palette'));
  const palette = screen.getByRole('dialog', { name: '命令面板' });
  expect(palette).toBeInTheDocument();

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: '命令面板' })).not.toBeInTheDocument();
  expect(screen.getByTestId('open-palette')).toBeInTheDocument();
});

test('翻译正文逐段显示带外框的译文，并自动切到阅读视图', async () => {
  const repository = createMemoryNoteRepository([sample({ body: '# 备份\n\n每周一次。' })], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
  const translate: TranslateService = {
    start: async ({ handlers }) => {
      handlers.onSegment({ index: 0, source: '# 备份', text: 'Backup' });
      handlers.onSegment({ index: 1, source: '每周一次。', text: 'Weekly.' });
    },
    cancel: vi.fn(),
  };

  render(<App store={store} translate={translate} />);
  await userEvent.click(screen.getByRole('button', { name: '翻译正文' }));

  await waitFor(() => expect(screen.getAllByRole('note', { name: '译文' })).toHaveLength(2));
  expect(screen.getByLabelText('阅读视图')).toBeInTheDocument();
  expect(screen.getByText('Weekly.')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '关闭译文' }));
  expect(screen.queryAllByRole('note', { name: '译文' })).toHaveLength(0);
});

test('对话视图不出现命令面板按钮', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  window.location.hash = '#/chat';

  render(<App store={store} ask={undefined} />);
  expect(screen.queryByTestId('open-palette')).not.toBeInTheDocument();
});
