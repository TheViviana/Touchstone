import {
  createAnythingLlmPublisher,
  createMemoryPublishLock,
  createMemoryPublishStorage,
  createOmlxAdapter,
  createRag2Adapter,
  createRagMaintenance,
} from '@adapters';
import type { Note } from '@kernel';
import type { PublishStorage } from '@ports';
import { createAskService, createNoteCitationLocator, createPublishPipeline } from '@services';
import { afterEach, expect, test } from 'vitest';
// @ts-expect-error 假服务是纯 JS 脚本，没有类型声明。
import { startFakeLlm } from '../../scripts/fake-services/llm.mjs';
// @ts-expect-error 假服务是纯 JS 脚本，没有类型声明。
import { startFakeRagStateful } from '../../scripts/fake-services/rag.mjs';

/**
 * 隔离烟雾（CI 无外部服务版）：HTTP 假桥 + 假 oMLX + 内存发布存储，走真实适配器与发布管线。
 * 覆盖 ADR 0003 的三条硬约束：发布后召回、撤回后不再召回、发布失败回滚保留旧版。
 */

const clock = { now: () => '2026-12-24T10:00:00.000Z' };
const TITLE = '砚/未分类/备份策略.md';

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    if (cleanup) await cleanup();
  }
});

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-smoke',
    title: '备份策略',
    status: 'reviewed',
    verdict: 'open',
    tags: [],
    source: { kind: 'manual', path: '', sha256: '', importedAt: clock.now() },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '# 备份策略\n\n每周做一次全量备份。\n',
    ...overrides,
  };
}

async function setup() {
  const ragBridge = await startFakeRagStateful();
  cleanups.push(() => ragBridge.close());
  const llm = await startFakeLlm({ apiKey: 'smoke-key' });
  cleanups.push(() => llm.close());

  const storage: PublishStorage = createMemoryPublishStorage();
  const publisher = createAnythingLlmPublisher({ storage, clock });
  const rag = createRag2Adapter({ baseUrl: ragBridge.url });
  let failNextRebuild = false;

  // 模拟 index_build：把 custom-documents 里的文档标题同步进假桥（相当于重建索引）。
  const maintenance = createRagMaintenance({
    runner: {
      async run() {
        if (failNextRebuild) {
          failNextRebuild = false;
          return { exitCode: 1, stdout: '', stderr: 'injected rebuild failure' };
        }
        const files = await storage.list('custom-documents');
        const docs = [];
        for (const file of files) {
          if (!file.endsWith('.json')) continue;
          const raw = await storage.read(`custom-documents/${file}`);
          if (!raw) continue;
          const parsed = JSON.parse(raw) as { title: string; pageContent?: string };
          docs.push({ title: parsed.title, text: parsed.pageContent ?? '' });
        }
        ragBridge.setDocs(docs);
        return { exitCode: 0, stdout: '', stderr: '' };
      },
    },
    build: { command: 'node', args: ['index_build.py'] },
    bridge: {
      health: async () => {
        const health = await rag.health();
        return {
          chunks: health.chunks,
          drift: health.drift,
          chunksFileFp: health.chunks_file_fp,
          loadedFp: health.loaded_fp,
        };
      },
      reload: async () => {
        const result = await rag.reload();
        return { reloaded: result.ok, loadedFp: result.ok ? 'fp-smoke' : 'fp-stale' };
      },
      docs: async () => (await rag.docs()).map((title) => ({ title, chunks: 1 })),
    },
  });

  const publish = createPublishPipeline({
    lock: createMemoryPublishLock(),
    publisher,
    log: publisher,
    storage,
    maintenance,
    rebuild: {
      docsDir: 'custom-documents',
      outFile: 'chunks.jsonl',
      manifestFile: 'chunks.jsonl.manifest.json',
      timeoutMs: 180_000,
    },
    llm: createOmlxAdapter({ baseUrl: llm.url, apiKey: llm.apiKey }),
  });

  const noteRead = async (id: string) => note({ id });
  const ask = createAskService({
    rag,
    notes: { read: noteRead },
    locator: createNoteCitationLocator({
      notes: { read: noteRead, list: async () => [note()] },
      log: publisher,
    }),
    clock,
  });

  return {
    rag,
    publish,
    ask,
    storage,
    failNextRebuild: () => {
      failNextRebuild = true;
    },
  };
}

test('隔离烟雾：发布后召回与引用回跳、重发失败回滚、撤回后不再召回、可再次发布', async () => {
  const { rag, publish, ask, failNextRebuild } = await setup();

  await publish.publish(note());
  expect(await rag.docs()).toEqual([TITLE]);
  expect((await rag.search('备份')).length).toBe(1);
  const answered = await ask.ask('备份怎么做？');
  expect(answered.citations[0]).toMatchObject({
    doc: TITLE,
    noteId: 'note-smoke',
    historical: false,
  });

  // 发布失败回滚：重建失败后旧版仍在索引与文档里，记录保持 published，不误标 failed。
  failNextRebuild();
  await expect(publish.publish(note({ body: '# 备份策略\n\n改版正文。\n' }))).rejects.toMatchObject(
    { code: 'RAG_PUBLISH_FAILED' },
  );
  expect((await publish.records())[0]?.status).toBe('published');
  expect(await rag.docs()).toEqual([TITLE]);
  expect((await rag.search('备份')).length).toBe(1);

  // 撤回后不再召回：/docs 消失、/search 无命中、/ask 引用为空。
  await publish.withdraw('note-smoke');
  expect(await rag.docs()).toEqual([]);
  expect(await rag.search('备份')).toEqual([]);
  const withdrawn = await ask.ask('备份怎么做？');
  expect(withdrawn.citations).toEqual([]);

  // 撤回后可以重新发布，索引恢复。
  await publish.publish(note({ body: '# 备份策略\n\n重新发布的正文。\n' }));
  expect(await rag.docs()).toEqual([TITLE]);
  expect((await rag.search('备份')).length).toBe(1);
});
