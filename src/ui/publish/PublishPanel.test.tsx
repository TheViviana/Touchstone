import type { Note } from '@kernel';
import { docIdFor, TouchstoneError } from '@kernel';
import type { MaintenanceHealth, PublishStorage, RagMaintenance } from '@ports';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { expect, test, vi } from 'vitest';
import { createMemoryPublishLock } from '../../adapters/memory/publish-lock';
import { createMemoryPublishStorage } from '../../adapters/memory/publish-storage';
import { createAnythingLlmPublisher } from '../../adapters/publishers/anythingllm';
import { createPublishPipeline } from '../../services/publish-pipeline';
import type { PublishPipeline } from '../../services/publish-pipeline';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { PublishPanel } from './PublishPanel';

const services = createTestServices();
const render = (ui: ReactElement) => renderWithServices(ui, services);

const clock = { now: () => '2026-12-23T09:00:00' };
const TITLE = '砚/方法/备份策略.md';

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-01J8',
    title: '备份策略',
    status: 'reviewed',
    verdict: 'open',
    tags: ['方法'],
    source: { kind: 'manual', path: '', sha256: '', importedAt: '2026-12-23T08:59:00+08:00' },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: '2026-12-23T08:59:00+08:00',
    updatedAt: '2026-12-23T09:00:00+08:00',
    body: '# 备份策略\n\n每周全量备份。\n',
    ...overrides,
  };
}

function setup(options: { rebuildExit?: number } = {}) {
  const storage: PublishStorage = createMemoryPublishStorage();
  const publisher = createAnythingLlmPublisher({ storage, clock });
  const calls: string[] = [];
  const health: MaintenanceHealth = {
    chunks: 3,
    drift: false,
    chunksFileFp: 'fp',
    loadedFp: 'fp-loaded',
  };
  const maintenance: RagMaintenance = {
    async rebuild() {
      calls.push('rebuild');
      return { exitCode: options.rebuildExit ?? 0, stdout: '', stderr: '' };
    },
    async reload() {
      calls.push('reload');
      return { reloaded: true, loadedFp: 'fp-loaded' };
    },
    async health() {
      calls.push('health');
      return health;
    },
    async docs() {
      calls.push('docs');
      return (await storage.list('custom-documents')).length > 0
        ? [{ title: TITLE, chunks: 3 }]
        : [];
    },
  };
  const pipeline: PublishPipeline = createPublishPipeline({
    lock: createMemoryPublishLock(),
    publisher,
    log: publisher,
    storage,
    maintenance,
    rebuild: {
      docsDir: 'custom-documents',
      outFile: '.touchstone/rag/chunks.jsonl',
      manifestFile: '.touchstone/rag/chunks.jsonl.manifest.json',
      timeoutMs: 180000,
    },
    llm: { async probe() {} },
  });
  return { pipeline, storage, calls, docPath: `custom-documents/${docIdFor(note().id)}.json` };
}

test('T1 重建退出码 1：界面显示 RAG_PUBLISH_FAILED，且 /reload 调用次数为 0', async () => {
  const { pipeline, calls, storage } = setup({ rebuildExit: 1 });

  render(<PublishPanel pipeline={pipeline} note={note()} />);
  await userEvent.click(screen.getByTestId('publish-action'));

  const alert = await screen.findByTestId('publish-error');
  expect(alert).toHaveTextContent('RAG_PUBLISH_FAILED');
  expect(alert).toHaveTextContent('重建失败时不会重载索引');
  expect(calls.filter((call) => call === 'reload')).toHaveLength(0);
  expect(await storage.list('custom-documents')).toEqual([]);
});

test('发布成功展示重建、重载、drift 与文档命中，并允许撤回', async () => {
  const { pipeline, calls } = setup();

  render(<PublishPanel pipeline={pipeline} note={note()} />);
  await userEvent.click(screen.getByTestId('publish-action'));

  const success = await screen.findByTestId('publish-success');
  expect(success).toHaveTextContent('发布成功');
  expect(success).toHaveTextContent('重建完成（退出码 0）');
  expect(success).toHaveTextContent('重载完成，指纹 fp-loaded');
  expect(success).toHaveTextContent('drift=false');
  expect(success).toHaveTextContent('文档命中 /docs');
  expect(screen.getByTestId('publish-status')).toHaveTextContent(`已发布（${TITLE}）`);
  expect(screen.getByTestId('withdraw-action')).toBeEnabled();

  await userEvent.click(screen.getByTestId('withdraw-action'));
  const withdrawn = await screen.findByTestId('publish-success');
  expect(withdrawn).toHaveTextContent('撤回成功');
  expect(withdrawn).toHaveTextContent('已确认移出 /docs');
  expect(calls).toEqual([
    'health',
    'rebuild',
    'reload',
    'health',
    'docs',
    'rebuild',
    'reload',
    'health',
    'docs',
  ]);
});

test('oMLX 不可用时界面显示 RAG_PUBLISH_FAILED，并说明未写入任何发布文件', async () => {
  const storage = createMemoryPublishStorage();
  const publisher = createAnythingLlmPublisher({ storage, clock });
  const pipeline = createPublishPipeline({
    lock: createMemoryPublishLock(),
    publisher,
    log: publisher,
    storage,
    maintenance: {
      async rebuild() {
        return { exitCode: 0, stdout: '', stderr: '' };
      },
      async reload() {
        return { reloaded: true, loadedFp: 'fp' };
      },
      async health() {
        return { chunks: 1, drift: false, chunksFileFp: 'fp', loadedFp: 'fp' };
      },
      async docs() {
        return [];
      },
    },
    rebuild: {
      docsDir: 'custom-documents',
      outFile: '.touchstone/rag/chunks.jsonl',
      manifestFile: '.touchstone/rag/chunks.jsonl.manifest.json',
      timeoutMs: 180000,
    },
    llm: {
      async probe() {
        throw new Error('offline');
      },
    },
  });

  render(<PublishPanel pipeline={pipeline} note={note()} />);
  await userEvent.click(screen.getByTestId('publish-action'));

  const alert = await screen.findByTestId('publish-error');
  expect(alert).toHaveTextContent('oMLX 暂不可用');
  expect(alert).toHaveTextContent('本次没有写入任何发布文件');
  expect(await storage.list('custom-documents')).toEqual([]);
});

test('未审核笔记禁用发布并给出可操作提示', () => {
  const { pipeline } = setup();
  render(<PublishPanel pipeline={pipeline} note={note({ status: 'draft' })} />);

  expect(screen.getByTestId('publish-action')).toBeDisabled();
  expect(screen.queryByTestId('sync-action')).not.toBeInTheDocument();
  expect(screen.getByText('需先审核通过才能发布')).toBeInTheDocument();
});

function outcomeStub(
  overrides: {
    action?: 'publish' | 'withdraw';
    steps?: Record<string, unknown>;
    status?: 'published' | 'withdrawn' | 'inconsistent';
  } = {},
) {
  return {
    action: overrides.action ?? 'publish',
    record: {
      noteId: 'note-01J8',
      docId: 'doc-1',
      docUuid: 'uuid-1',
      docPath: 'custom-documents/doc-1.json',
      publishedTitle: TITLE,
      previousPublishedTitles: [],
      contentHash: 'hash',
      publishedAt: '2026-12-23T09:00:00',
      status: overrides.status ?? 'published',
    },
    steps: { rebuild: null, reload: null, verify: null, ...overrides.steps },
  };
}

function stubPipeline(overrides: Partial<PublishPipeline> = {}): PublishPipeline {
  return {
    records: async () => [],
    publish: async () => outcomeStub() as never,
    withdraw: async () => outcomeStub({ action: 'withdraw', status: 'withdrawn' }) as never,
    ...overrides,
  };
}

test('记录读取失败时显示未发布；onChanged 在成功后触发；无指纹摘要', async () => {
  const onChanged = vi.fn();
  const pipeline = stubPipeline({
    records: async () => {
      throw new Error('log unreadable');
    },
    publish: async () =>
      outcomeStub({ steps: { reload: { reloaded: true, loadedFp: '' } } }) as never,
  });

  render(<PublishPanel pipeline={pipeline} note={note()} onChanged={onChanged} />);
  expect(screen.getByTestId('publish-status')).toHaveTextContent('RAG 未发布');

  await userEvent.click(screen.getByTestId('publish-action'));
  const success = await screen.findByTestId('publish-success');
  expect(success).toHaveTextContent('发布成功：');
  expect(success).toHaveTextContent('重载完成');
  expect(success).not.toHaveTextContent('指纹');
  expect(onChanged).toHaveBeenCalledTimes(1);
});

test('已发布只显示撤回；撤回后切回发布按钮，摘要覆盖 drift=true 与无步骤', async () => {
  const record = outcomeStub({ status: 'published' }).record;
  const withdraw = vi.fn().mockResolvedValue(
    outcomeStub({
      action: 'withdraw',
      status: 'withdrawn',
      steps: {
        rebuild: { exitCode: 0 },
        reload: { reloaded: true, loadedFp: '' },
        verify: { drift: true, chunks: 2 },
      },
    }),
  );
  const publish = vi.fn().mockResolvedValue(outcomeStub());
  const pipeline = stubPipeline({
    records: async () => [{ ...record, noteId: 'other-note' }, record] as never,
    withdraw: withdraw as never,
    publish: publish as never,
  });

  render(<PublishPanel pipeline={pipeline} note={note()} />);
  await screen.findByText(/已发布/);
  expect(screen.queryByTestId('publish-action')).not.toBeInTheDocument();
  expect(screen.getByTestId('sync-action')).toBeEnabled();

  await userEvent.click(screen.getByTestId('withdraw-action'));
  const first = await screen.findByTestId('publish-success');
  expect(first).toHaveTextContent('撤回成功');
  expect(first).toHaveTextContent('重建完成（退出码 0）');
  expect(first).toHaveTextContent('重载完成');
  expect(first).not.toHaveTextContent('指纹');
  expect(first).toHaveTextContent('drift=true');
  expect(first).toHaveTextContent('已确认移出 /docs');
  expect(screen.queryByTestId('withdraw-action')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('publish-action'));
  const second = await screen.findByTestId('publish-success');
  expect(second).toHaveTextContent('发布成功：');
});

test.each([
  ['LLM_UNAVAILABLE', 'oMLX 暂不可用'],
  ['LLM_AUTH_FAILED', 'oMLX 鉴权失败：请检查 API Key'],
  ['RAG_ROLLBACK_FAILED', '回滚失败，知识库已标记为不一致'],
  ['RAG_VERIFY_FAILED', '发布校验未通过'],
  ['STATE_INVALID', '操作被拒绝'],
  ['UNKNOWN_CODE', '请查看任务日志与 RAG 桥状态后重试'],
])('失败码 %s 映射为可操作中文文案', async (code, expected) => {
  const pipeline = stubPipeline({
    publish: async () => {
      throw new TouchstoneError(code as never, '原始失败');
    },
  });

  render(<PublishPanel pipeline={pipeline} note={note()} />);
  await userEvent.click(screen.getByTestId('publish-action'));

  const alert = await screen.findByTestId('publish-error');
  expect(alert).toHaveTextContent(code);
  expect(alert).toHaveTextContent(expected);
});

test('发布失败横幅走统一错误横幅：展示错误码、人话与查看帮助', async () => {
  const { pipeline } = setup({ rebuildExit: 1 });
  const onOpenExternal = vi.fn();
  render(<PublishPanel pipeline={pipeline} note={note()} onOpenExternal={onOpenExternal} />);
  await userEvent.click(screen.getByTestId('publish-action'));

  const alert = await screen.findByTestId('publish-error');
  expect(alert).toHaveTextContent('RAG_PUBLISH_FAILED');
  expect(alert).toHaveTextContent('发布到知识库失败');
  expect(alert).toHaveTextContent('重建失败时不会重载索引');
  await userEvent.click(screen.getByTestId('error-help'));
  expect(onOpenExternal).toHaveBeenCalledWith(
    'https://github.com/TheViviana/Touchstone/blob/main/docs/10-TROUBLESHOOTING.md#rag-与检索',
  );
});

test('待验证未记录时仍可发布；结论提示已移交 VerdictBar，面板不再占行渲染', () => {
  const { pipeline } = setup();
  render(<PublishPanel pipeline={pipeline} note={note({ verdict: 'open' })} />);
  expect(screen.getByTestId('publish-action')).toBeEnabled();
  expect(screen.queryByTestId('publish-verdict-advisory')).not.toBeInTheDocument();
});

test('保存并更新知识库走同步服务：先保存再发布，并切换同步中/结束暂态', async () => {
  const publish = vi.fn().mockResolvedValue(outcomeStub());
  const pipeline = stubPipeline({ publish: publish as never });
  const sync = {
    saveAndPublish: vi.fn(async () => ({ note: note(), outcome: outcomeStub() as never })),
  };
  const onSyncStateChange = vi.fn();
  const onChanged = vi.fn();

  render(
    <PublishPanel
      pipeline={pipeline}
      note={note()}
      sync={sync as never}
      onSyncStateChange={onSyncStateChange}
      onChanged={onChanged}
    />,
  );
  await userEvent.click(screen.getByTestId('sync-action'));

  expect(await screen.findByTestId('publish-success')).toHaveTextContent('发布成功');
  expect(sync.saveAndPublish).toHaveBeenCalledWith('note-01J8', expect.any(String));
  expect(publish).not.toHaveBeenCalled();
  expect(onSyncStateChange.mock.calls).toEqual([['syncing'], [null]]);
  expect(onChanged).toHaveBeenCalledTimes(1);
});

test('保存失败时不更新知识库并标记同步失败，给出保存失败指引', async () => {
  const publish = vi.fn();
  const pipeline = stubPipeline({ publish: publish as never });
  const sync = {
    saveAndPublish: vi.fn(async () => {
      throw new TouchstoneError('RAG_PUBLISH_FAILED', '磁盘只读', { cause: 'SAVE_FAILED' });
    }),
  };
  const onSyncStateChange = vi.fn();

  render(
    <PublishPanel
      pipeline={pipeline}
      note={note()}
      sync={sync as never}
      onSyncStateChange={onSyncStateChange}
    />,
  );
  await userEvent.click(screen.getByTestId('sync-action'));

  const alert = await screen.findByTestId('publish-error');
  expect(alert).toHaveTextContent('RAG_PUBLISH_FAILED');
  expect(alert).toHaveTextContent('保存失败，未更新知识库');
  expect(alert).toHaveTextContent('磁盘只读');
  expect(publish).not.toHaveBeenCalled();
  expect(onSyncStateChange.mock.calls).toEqual([['syncing'], ['failed']]);
});
