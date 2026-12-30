import type { Note } from '@kernel';
import { docIdFor } from '@kernel';
import type {
  MaintenanceDoc,
  MaintenanceHealth,
  PublishStorage,
  RagMaintenance,
  RebuildInput,
} from '@ports';
import { expect, test } from 'vitest';
import { createAnythingLlmPublisher } from '../adapters/publishers/anythingllm';
import { createPublishService } from './publish-service';
import {
  createPublishVerifier,
  rebuildIndex,
  reloadIndex,
  rollbackPublish,
  verifyIndex,
} from './publish-verifier';

const clock = { now: () => '2026-12-23T09:00:00' };

const REBUILD: RebuildInput = {
  docsDir: '/tmp/touchstone-smoke/docs',
  outFile: '/tmp/touchstone-smoke/chunks.jsonl',
  manifestFile: '/tmp/touchstone-smoke/chunks.jsonl.manifest.json',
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

interface MemoryEntry {
  text: string;
  mtime: number;
}

interface MemoryStorage extends PublishStorage {
  readonly files: Map<string, MemoryEntry>;
  guard: ((from: string, to: string) => void) | null;
}

function createMemoryStorage(): MemoryStorage {
  let tick = 0;
  const files = new Map<string, MemoryEntry>();
  const storage: MemoryStorage = {
    files,
    guard: null,

    async read(path) {
      return files.get(path)?.text ?? null;
    },

    async writeTemp(path, contents) {
      const temp = `${path}.tmp-${(tick += 1)}`;
      files.set(temp, { text: contents, mtime: tick });
      return temp;
    },

    async rename(from, to) {
      storage.guard?.(from, to);
      const entry = files.get(from);
      if (!entry) throw new Error(`临时文件不存在：${from}`);
      files.delete(from);
      files.set(to, { text: entry.text, mtime: (tick += 1) });
    },

    async remove(path) {
      files.delete(path);
    },

    async list(dir) {
      return [...files.keys()]
        .filter((path) => path.startsWith(`${dir}/`))
        .map((path) => path.slice(dir.length + 1))
        .sort();
    },
  };
  return storage;
}

interface FakeMaintenanceOptions {
  rebuildExit?: number;
  rebuildError?: Error;
  health?: Partial<MaintenanceHealth>;
  /** 只在第一次 health 调用时返回 drift=true，用于验证"回滚自身能校验通过"。 */
  driftOnce?: boolean;
  /** 只在第一次 docs 调用时用这份清单（模拟发布后索引里没出现该文档）。 */
  docsOnce?: MaintenanceDoc[];
  reloaded?: boolean;
  /** 只在第一次 reload 返回 false，用于验证撤回失败后回滚自身的重载能通过。 */
  reloadFailsOnce?: boolean;
  /** 指定第几次（1 基）reload 返回 false，用于让中途某次发布事务失败。 */
  reloadFailAt?: number[];
  /** 按 docs 调用序号（0 基）返回清单，用于模拟撤回后文档消失、重发后又出现。 */
  docs?: MaintenanceDoc[] | ((callIndex: number) => MaintenanceDoc[]);
  onRebuild?: () => void;
}

function fakeMaintenance(options: FakeMaintenanceOptions = {}) {
  const calls: string[] = [];
  const rebuilt: RebuildInput[] = [];
  const health: MaintenanceHealth = {
    chunks: 3,
    drift: false,
    chunksFileFp: 'fp-new',
    loadedFp: 'fp-new',
    ...options.health,
  };
  const maintenance: RagMaintenance = {
    async rebuild(input) {
      calls.push('rebuild');
      rebuilt.push(input);
      options.onRebuild?.();
      if (options.rebuildError) throw options.rebuildError;
      return { exitCode: options.rebuildExit ?? 0, stdout: 'ok', stderr: '' };
    },
    async reload() {
      calls.push('reload');
      const reloadCount = calls.filter((call) => call === 'reload').length;
      if (
        (options.reloadFailsOnce && reloadCount === 1) ||
        (options.reloadFailAt?.includes(reloadCount) ?? false)
      ) {
        return { reloaded: false, loadedFp: 'fp-old' };
      }
      return { reloaded: options.reloaded ?? true, loadedFp: 'fp-new' };
    },
    async health() {
      calls.push('health');
      if (options.driftOnce) {
        return { ...health, drift: calls.filter((call) => call === 'health').length === 1 };
      }
      return health;
    },
    async docs() {
      calls.push('docs');
      const docsCount = calls.filter((call) => call === 'docs').length;
      if (docsCount === 1 && options.docsOnce) return options.docsOnce;
      if (typeof options.docs === 'function') return options.docs(docsCount - 1);
      return options.docs ?? [{ title: TITLE, chunks: 3 }];
    },
  };
  return { maintenance, calls, rebuilt };
}

function setup(options: FakeMaintenanceOptions = {}) {
  const storage = createMemoryStorage();
  const publisher = createAnythingLlmPublisher({ storage, clock });
  const service = createPublishService({ publisher, log: publisher });
  const { maintenance, calls, rebuilt } = fakeMaintenance(options);
  const verifier = createPublishVerifier({
    service,
    publisher,
    log: publisher,
    storage,
    maintenance,
    rebuild: REBUILD,
  });
  const docPath = `custom-documents/${docIdFor(note().id)}.json`;
  return { storage, publisher, service, verifier, maintenance, calls, rebuilt, docPath };
}

/** 先发一版旧正文：直接走 publisher，等价于上一轮已发布的结果。 */
async function seedOld(publisher: ReturnType<typeof createAnythingLlmPublisher>) {
  return publisher.publish({
    note: note({ body: '# OLD\n\n旧正文。\n' }),
    docId: docIdFor(note().id),
    title: TITLE,
    contentHash: 'old-hash',
  });
}

test('T1 重建失败：抛 RAG_PUBLISH_FAILED，旧文档仍是 OLD，且没有 reload', async () => {
  const { storage, publisher, verifier, calls, docPath } = setup({ rebuildExit: 1 });
  await seedOld(publisher);

  await expect(verifier.publish(note({ body: '# NEW\n\n新正文。\n' }))).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
  });

  expect(storage.files.get(docPath)?.text).toContain('OLD');
  expect(storage.files.get(docPath)?.text).not.toContain('NEW');
  expect(calls).toEqual(['rebuild']);
});

test('T2 health 返回 drift=true 时 verifyIndex 抛 RAG_VERIFY_FAILED', async () => {
  const { maintenance } = setup({ health: { drift: true } });

  await expect(verifyIndex({ maintenance, expectedTitle: TITLE })).rejects.toMatchObject({
    code: 'RAG_VERIFY_FAILED',
  });
});

test('T2 发布路径 drift=true：抛 RAG_VERIFY_FAILED 并回滚到旧正文', async () => {
  const { storage, publisher, verifier, calls, docPath } = setup({ driftOnce: true });
  await seedOld(publisher);

  await expect(verifier.publish(note({ body: '# NEW\n\n新正文。\n' }))).rejects.toMatchObject({
    code: 'RAG_VERIFY_FAILED',
  });

  expect(calls.filter((call) => call === 'reload')).toHaveLength(2);
  expect(storage.files.get(docPath)?.text).toContain('OLD');
});

test('T3 恢复旧文档失败：抛 RAG_ROLLBACK_FAILED 且记录标记为 failed', async () => {
  const { storage, publisher, verifier, docPath } = setup({
    rebuildExit: 1,
    onRebuild: () => {
      storage.guard = (_from, to) => {
        if (to === docPath) throw new Error('restore failed');
      };
    },
  });
  await seedOld(publisher);

  await expect(verifier.publish(note({ body: '# NEW\n\n新正文。\n' }))).rejects.toMatchObject({
    code: 'RAG_ROLLBACK_FAILED',
  });

  const record = await publisher.read(docIdFor(note().id));
  expect(record?.status).toBe('failed');
});

test('发布成功后状态为 published，控制点顺序固定为 rebuild → reload → health → docs', async () => {
  const { verifier, calls, publisher } = setup();

  const record = await verifier.publish(note());

  expect(calls).toEqual(['rebuild', 'reload', 'health', 'docs']);
  expect(record.status).toBe('published');
  expect((await publisher.read(record.docId))?.publishedTitle).toBe(TITLE);
});

test('重建通过但 /docs 缺该文档同样视为校验失败并回滚', async () => {
  const { storage, publisher, verifier, docPath } = setup({ docsOnce: [] });
  await seedOld(publisher);

  await expect(verifier.publish(note({ body: '# NEW\n\n新正文。\n' }))).rejects.toMatchObject({
    code: 'RAG_VERIFY_FAILED',
  });
  expect(storage.files.get(docPath)?.text).toContain('OLD');
});

test('首次发布失败回滚后文档与发布记录都不留痕', async () => {
  const { storage, verifier } = setup({ rebuildExit: 1 });

  await expect(verifier.publish(note())).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });
  expect(await storage.list('custom-documents')).toEqual([]);
  expect(await storage.list('.touchstone/publish-log')).toEqual([]);
});

test('记录被标记为 failed 时拒绝继续发布（阻断后续发布）', async () => {
  const { publisher, service, verifier, storage } = setup();
  const record = await service.publish(note());
  await publisher.rollback({ ...record, status: 'published' });

  await expect(verifier.publish(note())).rejects.toMatchObject({ code: 'STATE_INVALID' });
  expect((await publisher.read(record.docId))?.status).toBe('failed');
  expect(await storage.list('custom-documents')).toHaveLength(1);
});

test('verifyIndex 传 expected=absent 时要求该标题已从 /docs 消失', async () => {
  const { maintenance } = setup();

  await expect(
    verifyIndex({ maintenance, expectedTitle: TITLE, expected: 'absent' }),
  ).rejects.toMatchObject({ code: 'RAG_VERIFY_FAILED' });

  const empty = fakeMaintenance({ docs: [] });
  await expect(
    verifyIndex({ maintenance: empty.maintenance, expectedTitle: TITLE, expected: 'absent' }),
  ).resolves.toMatchObject({ drift: false });
});

test('回滚后记录恢复为发布前的旧记录（标题与哈希都不变）', async () => {
  const { publisher, verifier } = setup({ rebuildExit: 1 });
  const before = await seedOld(publisher);

  await expect(verifier.publish(note({ body: '# NEW\n\n新正文。\n' }))).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
  });

  const after = await publisher.read(before.docId);
  expect(after).toMatchObject({
    publishedTitle: before.publishedTitle,
    contentHash: before.contentHash,
    previousPublishedTitles: before.previousPublishedTitles,
  });
});

test('重建失败后回滚不再重试重建（R7：只放回旧 JSON）', async () => {
  const { publisher, verifier, rebuilt } = setup({ rebuildExit: 1 });
  await seedOld(publisher);

  await expect(verifier.publish(note({ body: '# NEW\n新正文。\n' }))).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
  });
  expect(rebuilt).toEqual([REBUILD]);
});

test('rollbackPublish 恢复旧文档后重建、重载并按旧标题校验', async () => {
  const { storage, publisher, service } = setup();
  const before = await seedOld(publisher);
  const previousBody = storage.files.get(before.docPath)?.text ?? null;
  const record = await service.publish(note({ body: '# NEW\n新正文。\n' }));
  const { maintenance, calls } = fakeMaintenance();

  await rollbackPublish({
    storage,
    log: publisher,
    publisher,
    maintenance,
    rebuild: REBUILD,
    record,
    previousBody,
    previousLog: before,
  });

  expect(calls).toEqual(['rebuild', 'reload', 'health', 'docs']);
});

test('W1 撤回重建失败：文档与 publish-log 恢复为已发布，且不 reload', async () => {
  const { storage, publisher, verifier, calls, docPath } = setup({ rebuildExit: 1 });
  const before = await seedOld(publisher);

  await expect(verifier.withdraw(note().id)).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });

  expect(storage.files.get(docPath)?.text).toContain('OLD');
  expect((await publisher.read(before.docId))?.status).toBe('published');
  expect(calls).toEqual(['rebuild']);
});

test('W2 撤回重载失败：恢复旧文档后完整回滚，旧标题仍在校验通过', async () => {
  const { storage, publisher, verifier, calls, docPath } = setup({ reloadFailsOnce: true });
  await seedOld(publisher);

  await expect(verifier.withdraw(note().id)).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });

  expect(storage.files.get(docPath)?.text).toContain('OLD');
  expect(calls).toEqual(['rebuild', 'reload', 'rebuild', 'reload', 'health', 'docs']);
});

test('W3 撤回后回滚失败：记录标记 failed 并抛 RAG_ROLLBACK_FAILED', async () => {
  const { storage, publisher, verifier, docPath } = setup({
    rebuildExit: 1,
    onRebuild: () => {
      storage.guard = (_from, to) => {
        if (to === docPath) throw new Error('restore failed');
      };
    },
  });
  const before = await seedOld(publisher);

  await expect(verifier.withdraw(note().id)).rejects.toMatchObject({
    code: 'RAG_ROLLBACK_FAILED',
  });

  expect((await publisher.read(before.docId))?.status).toBe('failed');
});

test('rebuildIndex 在退出码非 0 时抛 RAG_PUBLISH_FAILED，cause 带退出码', async () => {
  const { maintenance } = setup({ rebuildExit: 2 });

  const error = await rebuildIndex(maintenance, REBUILD).catch((thrown: unknown) => thrown);

  expect(error).toMatchObject({ code: 'RAG_PUBLISH_FAILED' });
  expect((error as { cause?: unknown }).cause).toMatchObject({ exitCode: 2 });
});

test('rebuildIndex 在进程启动失败时同样映射为 RAG_PUBLISH_FAILED', async () => {
  const { maintenance } = setup({ rebuildError: new Error('spawn python3 ENOENT') });

  await expect(rebuildIndex(maintenance, REBUILD)).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
  });
});

test('reloadIndex 在 reloaded=false 时抛 RAG_PUBLISH_FAILED，成功时返回加载指纹', async () => {
  await expect(reloadIndex(setup({ reloaded: false }).maintenance)).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
  });
  await expect(reloadIndex(setup().maintenance)).resolves.toEqual({
    reloaded: true,
    loadedFp: 'fp-new',
  });
});

test('撤回后可以重新发布：记录回到 published，文档与 /docs 按新标题恢复', async () => {
  const nextTitle = '砚/方法/备份策略 v2.md';
  const { verifier, publisher, storage, docPath } = setup({
    docs: (index) =>
      index === 0
        ? [{ title: TITLE, chunks: 3 }]
        : index === 1
          ? []
          : [{ title: nextTitle, chunks: 3 }],
  });

  await verifier.publish(note());
  const withdrawn = await verifier.withdraw(note().id);
  expect(withdrawn.status).toBe('withdrawn');

  const record = await verifier.publish(
    note({ title: '备份策略 v2', body: '# 备份策略 v2\n\n新正文。\n' }),
  );

  expect(record.status).toBe('published');
  expect(record.publishedTitle).toBe(nextTitle);
  expect(record.previousPublishedTitles).toContain(TITLE);
  expect(storage.files.get(docPath)?.text).toContain('新正文');
  expect((await publisher.read(record.docId))?.status).toBe('published');
});

test('撤回后重新发布失败（重载失败）：回滚保留 withdrawn 记录并抛原始错误码，不标记不一致', async () => {
  const { verifier, publisher, storage } = setup({
    // 第 1 次 /docs 有文档（首次发布校验）；撤回与回滚时文档都已移出。
    docs: (index) => (index === 0 ? [{ title: TITLE, chunks: 3 }] : []),
    // 第 1 次 reload 属于首次发布，第 2 次属于撤回，第 3 次属于重新发布（让它失败）。
    reloadFailAt: [3],
  });

  const first = await verifier.publish(note());
  expect((await verifier.withdraw(note().id)).status).toBe('withdrawn');

  await expect(verifier.publish(note({ body: '# NEW\n\n新正文。\n' }))).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
  });

  const after = await publisher.read(first.docId);
  expect(after?.status).toBe('withdrawn');
  expect(await storage.list('custom-documents')).toEqual([]);
  expect(await storage.list('.touchstone/publish-log')).toHaveLength(1);
});

test('English：重建、重载与校验错误文案随 locale 输出', async () => {
  const rebuildError = await rebuildIndex(
    setup({ rebuildExit: 2 }).maintenance,
    REBUILD,
    'en',
  ).catch((thrown: unknown) => thrown);
  expect(rebuildError).toMatchObject({ message: 'Index rebuild failed (exit code 2)' });

  const reloadError = await reloadIndex(setup({ reloaded: false }).maintenance, 'en').catch(
    (thrown: unknown) => thrown,
  );
  expect(reloadError).toMatchObject({
    message: 'The RAG bridge rejected reloading the index',
  });

  const { maintenance } = setup();
  await expect(
    verifyIndex({ maintenance, expectedTitle: TITLE, expected: 'absent' }, 'en'),
  ).rejects.toMatchObject({
    message: `Document is still in /docs after rollback: ${TITLE}`,
  });
});
