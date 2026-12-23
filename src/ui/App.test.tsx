import { createMemoryJobQueue, createMemoryNoteRepository } from '@adapters';
import type { Note } from '@kernel';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { createWorkspaceStore } from '@services';
import type { CleanService, PublishPipeline } from '@services';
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
  expect(screen.getByRole('table')).toBeInTheDocument();
  expect(screen.getByRole('cell', { name: '每周' })).toBeInTheDocument();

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

test('列表摘录在命中点开窗并使用默认 96 窗口', async () => {
  const body = `${'前置内容'.repeat(30)}备份策略${'后续内容'.repeat(30)}`;
  const repository = createMemoryNoteRepository([sample({ body })], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  render(<App store={store} />);

  await userEvent.type(screen.getByLabelText('搜索笔记'), '备份策略');
  const excerptNode = screen.getByTestId('note-excerpt');
  expect(excerptNode.textContent).toContain('备份策略');
  expect(excerptNode.textContent?.length ?? 0).toBeGreaterThanOrEqual(90);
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

  expect(screen.getByRole('navigation', { name: '文档大纲' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '切换大纲' }));
  expect(screen.queryByRole('navigation', { name: '文档大纲' })).toBeNull();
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

test('注入任务队列后，阅读列展示最近任务与失败原因', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  const jobs = createMemoryJobQueue({ clock, ids });
  const job = await jobs.enqueue({ kind: 'import', input: { sourcePath: 'a.docx' } });
  await jobs.finish({ id: job.id, status: 'failed', error: '不支持的文件类型：a.docx' });

  render(<App store={store} jobs={jobs} />);

  const row = await screen.findByTestId('job-row');
  expect(row).toHaveTextContent('import');
  expect(row).toHaveTextContent('不支持的文件类型：a.docx');
});

test('挂载导入待审核区，状态下拉不再提供已审核以绕过闸门', async () => {
  const repository = createMemoryNoteRepository([sample()], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
  const staging = {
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
    discard: async () => {
      throw new Error('未使用');
    },
    enterReview: async () => {
      throw new Error('未使用');
    },
  };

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
  const repository = createMemoryNoteRepository([sample({ status: 'reviewed' })], clock);
  const store = createWorkspaceStore({ repository, clock, ids });
  await store.load();
  await store.open('n1');
  const pipeline: PublishPipeline = {
    publish: async () => {
      throw new Error('未使用');
    },
    withdraw: async () => {
      throw new Error('未使用');
    },
    records: async () => [
      {
        noteId: 'n1',
        docId: 'kb-abc',
        docUuid: '5ad626d5-3f70-5f68-abea-795c98c51751',
        docPath: 'custom-documents/kb-abc.json',
        publishedTitle: '金石/备份/备份策略.md',
        previousPublishedTitles: [],
        contentHash: 'h',
        publishedAt: '2026/12/23 09:00:00',
        status: 'published',
      },
    ],
  };

  render(<App store={store} publish={pipeline} />);

  expect(screen.getByTestId('publish-panel')).toBeInTheDocument();
  expect(await screen.findByTestId('note-publish')).toHaveTextContent('RAG 已发布');
  expect(screen.getByTestId('publish-status')).toHaveTextContent('已发布');
  expect(screen.getByTestId('withdraw-action')).toBeEnabled();
});
