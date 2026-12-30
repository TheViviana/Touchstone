import type { Note } from '@kernel';
import { TouchstoneError, docIdFor } from '@kernel';
import type {
  MaintenanceDoc,
  MaintenanceHealth,
  PublishStorage,
  RagMaintenance,
  RebuildInput,
} from '@ports';
import { expect, test } from 'vitest';
import { createAnythingLlmPublisher } from '../adapters/publishers/anythingllm';
import { createMemoryPublishLock } from '../adapters/memory/publish-lock';
import { createMemoryPublishStorage } from '../adapters/memory/publish-storage';
import { createPublishPipeline, publishStatusLabel } from './publish-pipeline';
import type { PublishPipelineDeps } from './publish-pipeline';

const clock = { now: () => '2026-12-23T09:00:00' };

const REBUILD: RebuildInput = {
  docsDir: '/tmp/touchstone-test/docs',
  outFile: '/tmp/touchstone-test/chunks.jsonl',
  manifestFile: '/tmp/touchstone-test/chunks.jsonl.manifest.json',
  timeoutMs: 180000,
};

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
    body: '# 备份策略\n\nBackup weekly.\n',
    ...overrides,
  };
}

interface FakeMaintenanceOptions {
  rebuildExit?: number;
  healthError?: Error;
  docs?: MaintenanceDoc[];
  rebuildHook?: () => Promise<void>;
}

function fakeMaintenance(options: FakeMaintenanceOptions = {}, storage?: PublishStorage) {
  const calls: string[] = [];
  const health: MaintenanceHealth = {
    chunks: 3,
    drift: false,
    chunksFileFp: 'fp-new',
    loadedFp: 'fp-new',
  };
  const maintenance: RagMaintenance = {
    async rebuild() {
      calls.push('rebuild');
      if (options.rebuildHook) await options.rebuildHook();
      return { exitCode: options.rebuildExit ?? 0, stdout: 'ok', stderr: '' };
    },
    async reload() {
      calls.push('reload');
      return { reloaded: true, loadedFp: 'fp-new' };
    },
    async health() {
      calls.push('health');
      if (options.healthError) throw options.healthError;
      return health;
    },
    async docs() {
      calls.push('docs');
      if (options.docs) return options.docs;
      // 与真实桥同口径：/docs 反映 custom-documents 里实际存在的文档。
      if (storage) {
        return (await storage.list('custom-documents')).length > 0
          ? [{ title: TITLE, chunks: 3 }]
          : [];
      }
      return [{ title: TITLE, chunks: 3 }];
    },
  };
  return { maintenance, calls };
}

function setup(
  overrides: Partial<FakeMaintenanceOptions> = {},
  llm: PublishPipelineDeps['llm'] = { async probe() {} },
) {
  const storage = createMemoryPublishStorage();
  const publisher = createAnythingLlmPublisher({ storage, clock });
  const { maintenance, calls } = fakeMaintenance(overrides, storage);
  const llmCalls: string[] = [];
  const deps: PublishPipelineDeps = {
    lock: createMemoryPublishLock(),
    publisher,
    log: publisher,
    storage,
    maintenance,
    rebuild: REBUILD,
    llm: {
      async probe() {
        llmCalls.push('probe');
        await llm.probe();
      },
    },
  };
  return { storage, publisher, calls, llmCalls, deps, pipeline: createPublishPipeline(deps) };
}

const llmOffline = {
  async probe() {
    throw new TouchstoneError('LLM_UNAVAILABLE', '无法连接 oMLX');
  },
};

const docPath = `custom-documents/${docIdFor(note().id)}.json`;

test('发布成功：固定顺序是 health → oMLX → rebuild → reload → health → docs，并回传阶段结果', async () => {
  const { pipeline, calls, llmCalls, publisher } = setup();

  const outcome = await pipeline.publish(note());

  expect(calls).toEqual(['health', 'rebuild', 'reload', 'health', 'docs']);
  expect(llmCalls).toEqual(['probe']);
  expect(outcome).toMatchObject({
    action: 'publish',
    steps: {
      rebuild: { exitCode: 0 },
      reload: { reloaded: true, loadedFp: 'fp-new' },
      verify: { drift: false, chunks: 3 },
    },
  });
  expect(outcome.record.status).toBe('published');
  expect((await publisher.read(outcome.record.docId))?.publishedTitle).toBe(TITLE);
});

test('T2 oMLX 不可用：预检在写入前抛出，custom-documents 无新文件且旧文档字节不变', async () => {
  const { pipeline, publisher, storage } = setup({}, llmOffline);
  const old = await publisher.publish({
    note: note({ body: '# OLD\n\n旧正文。\n' }),
    docId: docIdFor(note().id),
    title: TITLE,
    contentHash: 'old-hash',
  });
  const before = await storage.read(old.docPath);

  await expect(pipeline.publish(note({ body: '# NEW\n\n新正文。\n' }))).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
    cause: 'LLM_UNAVAILABLE',
  });

  expect(await storage.read(old.docPath)).toBe(before);
  expect(await storage.read(docPath)).not.toContain('NEW');
  expect(await storage.list('custom-documents')).toHaveLength(1);
});

test('T2 首次发布预检失败：custom-documents 与 publish-log 都不留文件', async () => {
  const { pipeline, storage } = setup({}, llmOffline);

  await expect(pipeline.publish(note())).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
    cause: 'LLM_UNAVAILABLE',
  });
  expect(await storage.list('custom-documents')).toEqual([]);
  expect(await storage.list('.touchstone/publish-log')).toEqual([]);
});

test('T3 已持锁时再次发布：抛 STATE_INVALID，且不产生任何写入', async () => {
  const { pipeline, deps, storage } = setup();
  const lease = await deps.lock.acquire();

  try {
    await expect(pipeline.publish(note())).rejects.toMatchObject({ code: 'STATE_INVALID' });
    expect(await storage.list('custom-documents')).toEqual([]);
    expect(await storage.list('.touchstone/publish-log')).toEqual([]);
  } finally {
    await lease.release();
  }
});

test('组装层固定注入预检：桥不可达时在写入前失败（没有预检就会写出半成品）', async () => {
  const { pipeline, storage, calls } = setup({
    healthError: new TouchstoneError('RAG_UNAVAILABLE', '无法连接 RAG'),
  });

  await expect(pipeline.publish(note())).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });
  expect(calls).toEqual(['health']);
  expect(await storage.list('custom-documents')).toEqual([]);
});

test('oMLX 鉴权失败直达界面：不写入、不重建', async () => {
  const { deps, storage } = setup();
  deps.llm = {
    async probe() {
      throw new TouchstoneError('LLM_AUTH_FAILED', 'oMLX 鉴权失败');
    },
  };
  const pipeline = createPublishPipeline(deps);

  await expect(pipeline.publish(note())).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });
  expect(await storage.list('custom-documents')).toEqual([]);
});

test('重建失败：抛 RAG_PUBLISH_FAILED，回滚旧版本且不回传 reload 阶段', async () => {
  const { pipeline, publisher, calls, storage } = setup({ rebuildExit: 1 });
  const old = await publisher.publish({
    note: note({ body: '# OLD\n\n旧正文。\n' }),
    docId: docIdFor(note().id),
    title: TITLE,
    contentHash: 'old-hash',
  });

  await expect(pipeline.publish(note({ body: '# NEW\n\n新正文。\n' }))).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
  });

  expect(calls).toEqual(['health', 'rebuild']);
  expect(await storage.read(old.docPath)).toContain('OLD');
  expect((await publisher.read(old.docId))?.contentHash).toBe('old-hash');
});

test('撤回成功：移出文档 → 重建 → 重载 → 校验 /docs 已消失', async () => {
  const { pipeline, publisher, calls } = setup();
  await pipeline.publish(note());

  calls.length = 0;
  const outcome = await pipeline.withdraw(note().id);

  expect(calls).toEqual(['rebuild', 'reload', 'health', 'docs']);
  expect(outcome).toMatchObject({
    action: 'withdraw',
    record: { status: 'withdrawn' },
    steps: { rebuild: { exitCode: 0 }, verify: { drift: false } },
  });
  expect((await publisher.read(docIdFor(note().id)))?.status).toBe('withdrawn');
});

test('撤回重建失败：不触发 /reload', async () => {
  const options: FakeMaintenanceOptions = {};
  const { pipeline, calls } = setup(options);
  await pipeline.publish(note());

  options.rebuildExit = 1;
  calls.length = 0;

  await expect(pipeline.withdraw(note().id)).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
  });
  expect(calls.filter((call) => call === 'reload')).toEqual([]);
});

test('records 返回发布记录视图，状态文案一致', async () => {
  const { pipeline } = setup();
  await pipeline.publish(note());

  const records = await pipeline.records();
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    noteId: note().id,
    docId: docIdFor(note().id),
    publishedTitle: TITLE,
    status: 'published',
  });
  expect(publishStatusLabel('published')).toBe('已发布');
  expect(publishStatusLabel('withdrawn')).toBe('已撤回');
  expect(publishStatusLabel('failed')).toBe('不一致');
});

test('REG-020 并发调用不串改进行中事务的阶段结果：排队失败的第二调用不会清空第一次的 steps', async () => {
  let releaseRebuild: () => void = () => {};
  let markRebuildStarted: () => void = () => {};
  const rebuildStarted = new Promise<void>((resolve) => {
    markRebuildStarted = resolve;
  });
  const { pipeline } = setup({
    rebuildHook: () => {
      markRebuildStarted();
      return new Promise<void>((resolve) => {
        releaseRebuild = resolve;
      });
    },
  });

  const first = pipeline.publish(note());
  await rebuildStarted;
  await expect(pipeline.publish(note())).rejects.toMatchObject({ code: 'STATE_INVALID' });
  releaseRebuild();

  const outcome = await first;
  expect(outcome.steps).toEqual({
    rebuild: { exitCode: 0 },
    reload: { reloaded: true, loadedFp: 'fp-new' },
    verify: { drift: false, chunks: 3 },
  });
});

test('English：发布状态标签与事务错误文案随 locale 输出', async () => {
  expect(publishStatusLabel('published', 'en')).toBe('Published');
  expect(publishStatusLabel('withdrawn', 'en')).toBe('Withdrawn');
  expect(publishStatusLabel('failed', 'en')).toBe('Inconsistent');

  const { pipeline } = setup({ rebuildExit: 1 });
  await expect(pipeline.publish(note(), 'en')).rejects.toMatchObject({
    message: 'Index rebuild failed (exit code 1)',
  });
});
